// @vitest-environment jsdom
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('virtual:asset-overrides', () => ({ default: { sfx: [], music: [], textures: [], voice: [] } }))

// ─── A stand-in for the audio graph: it only writes down what is started ────
interface Src { buffer: { name?: string }; loop: boolean; loopStart: number; loopEnd: number; at: number; offset: number; dur?: number; stopped: number | null; playbackRate: { value: number }; onended: (() => void) | null }
const h = vi.hoisted(() => {
  const srcs: unknown[] = []
  const param = () => ({ value: 1, setValueAtTime () {}, cancelScheduledValues () {}, setTargetAtTime () {}, exponentialRampToValueAtTime () {}, linearRampToValueAtTime () {} })
  const node = () => { const n: Record<string, unknown> = { gain: param(), connect: (d: unknown) => d, disconnect () {} }; return n }
  const ctx = {
    currentTime: 100,
    state: 'running',
    createGain: node,
    createStereoPanner: () => ({ ...node(), pan: param() }),
    createBiquadFilter: () => ({ ...node(), frequency: param(), Q: param() }),
    createBufferSource: () => {
      const s = { buffer: null as unknown, loop: false, loopStart: 0, loopEnd: 0, at: -1, offset: 0, dur: undefined as number | undefined, stopped: null as number | null, playbackRate: { value: 1 }, onended: null, connect: (d: unknown) => d, addEventListener () {}, start (at: number, offset = 0, dur?: number) { s.at = at; s.offset = offset; s.dur = dur; srcs.push(s) }, stop (t: number) { s.stopped = t } }
      return s
    }
  }
  const graph = { ctx, sfx: node(), music: node(), voice: node() }
  return { srcs, ctx, graph, tier: 'weak', synth: 0 }
})
vi.mock('@/game/audio/engine', () => ({ audio: () => h.graph, audioAllowed: () => true, canPlay: () => true, duckMusic: () => {}, noise: () => null, pulse: () => null, midiHz: (m: number) => m }))
vi.mock('@/game/engine/sceneTier', () => ({ deviceTier: () => h.tier }))
vi.mock('@/game/audio/songs', async (orig) => ({
  ...(await orig<typeof import('@/game/audio/songs')>()),
  makeOut: () => ({ ctx: h.ctx, master: h.graph.music, ch: () => null, shared: () => null, dispose: () => {} }),
  playStep: () => { h.synth++ },
  warmSong: () => true
}))

import table from '@/game/audio/recordings.json'
import { getSong, songSeconds, type SongId } from '@/game/audio/songs'
import * as recordings from '@/game/audio/recordings'
import { __resetMusic, currentMusic, isMusicRunning, playMusic, setSongStartHint, stopMusic } from '@/game/audio/music'
import { RECIPES, installSynth, loadSfxOverrides } from '@/game/audio/synth'
import { sfx, type SfxName } from '@/game/audio/sfx'
import { sourceHash } from '../../tools/audio-source-hash.mjs'

const srcs = h.srcs as Src[]
const songs = table.songs as Record<string, { v: string; pass: number; bar: number; loop?: number[] }>
const sounds = table.sounds as unknown as Record<string, [number, number]>
const DIR = 'public/audio/rec'

let fetches: string[] = []
let fail = false
beforeEach(() => {
  vi.useFakeTimers()
  fetches = []
  fail = false
  h.tier = 'weak'
  h.synth = 0
  h.ctx.currentTime = 100
  srcs.length = 0
  recordings.__resetRecordings()
  vi.stubGlobal('fetch', (u: string) => { fetches.push(u.replace(/^.*\/rec\/|\.ogg.*$/g, '')); return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(Object.assign(new ArrayBuffer(8))) }) })
  vi.stubGlobal('OfflineAudioContext', class {
    decodeAudioData (): Promise<unknown> { return fail ? Promise.reject(new Error('no ogg')) : Promise.resolve({ name: 'buf' }) }
  })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  __resetMusic()
  setSongStartHint(null)
  vi.runOnlyPendingTimers()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
/** Let time pass: the audio clock and the timers together. */
const pass = async (s: number): Promise<void> => {
  for (let t = 0; t < s; t += 0.25) { h.ctx.currentTime += 0.25; await vi.advanceTimersByTimeAsync(250) }
}
const settle = (): Promise<void> => vi.advanceTimersByTimeAsync(1).then(() => {})

describe('the files', () => {
  it('there is one for every song, as long as the song says, and none is left over', () => {
    const ids = Object.keys(songs) as SongId[]
    expect(ids.sort()).toEqual(['blaze', 'boss', 'circuit', 'cryo', 'drift', 'drill', 'fortress', 'gale', 'hub', 'intro', 'magnet', 'neon', 'rotor', 'scrapyard', 'tide', 'volt'])
    for (const id of ids) {
      const s = getSong(id)
      expect(songs[id]!.pass, id).toBeCloseTo(songSeconds(s), 3)
      expect(songs[id]!.bar, id).toBeCloseTo(240 / s.bpm, 3)
      const loop = songs[id]!.loop
      expect(Boolean(loop), id).toBe(id === 'boss' || id === 'intro')
      // What repeats is exactly the song from its loop bar to its end.
      if (loop) expect(loop[1]! - loop[0]!).toBeCloseTo((s.bars - s.loopBar) * (240 / s.bpm), 3)
      else expect(s.loopBar, id).toBe(0)
    }
    expect(readdirSync(DIR).sort()).toEqual([...ids, 'sounds'].map(i => `${i}.ogg`).sort())
  })

  it('every hash in the table is its file\'s, so no cache plays an old take; all together stay small', () => {
    const v = (f: string) => createHash('sha1').update(readFileSync(`${DIR}/${f}.ogg`)).digest('hex').slice(0, 8)
    for (const [id, s] of Object.entries(songs)) expect(v(id), id).toBe(s.v)
    expect(v('sounds')).toBe(table.soundsV)
    const size = (f: string) => statSync(`${DIR}/${f}`).size
    expect(readdirSync(DIR).reduce((n, f) => n + size(f), 0)).toBeLessThan(8e6)
    expect(size('sounds.ogg')).toBeLessThan(250e3)
  })

  it('they were recorded from the songs and recipes as they are now (else: pnpm audio:record)', () => {
    expect(sourceHash(process.cwd())).toBe(table.source)
  })

  it('every sound has a file: its own, or a place in the one of the recipes', () => {
    const own = new Set(readdirSync('public/audio/sfx').map(f => f.slice(0, f.lastIndexOf('.'))))
    for (const n of Object.keys(RECIPES)) expect(own.has(n) || n in sounds, n).toBe(true)
    // None runs into the next.
    const all = Object.values(sounds).sort((a, b) => a[0] - b[0])
    all.slice(1).forEach((s, i) => expect(s[0] - (all[i]![0] + all[i]![1])).toBeGreaterThan(0.05))
    expect(existsSync(`${DIR}/sounds.ogg`)).toBe(true)
  })
})

describe('the recorded music', () => {
  it('a strong device composes, and asks for no file', async () => {
    h.tier = 'strong'
    playMusic('blaze')
    await pass(1)
    expect(fetches).toEqual([])
    expect(h.synth).toBeGreaterThan(0)
  })

  it.each(['medium', 'weak'])('a %s device plays the file, and voices not one note', async (tier) => {
    h.tier = tier
    playMusic('blaze')
    expect(isMusicRunning()).toBe(true)
    expect(currentMusic()).toBe('blaze')
    await pass(40)
    expect(h.synth).toBe(0)
    expect(srcs[0]!.offset).toBe(0)
    // Its own song first, then what may come next; each asked for once.
    expect(fetches).toEqual(['blaze', 'boss', 'drift'])
  })

  it('passes and songs follow each other to the sample, area theme → drift → circuit → area theme', async () => {
    playMusic('blaze')
    const len = (id: string) => songs[id]!.pass
    const twice = 2 * len('blaze')
    expect(len('blaze')).toBeLessThan(45)
    await pass(twice + len('drift') + len('circuit') + 5)
    const at = srcs.map(s => s.at)
    expect(at).toHaveLength(5)
    ;[len('blaze'), len('blaze'), len('drift'), len('circuit')].forEach((d, i) => expect(at[i + 1]! - at[i]!).toBeCloseTo(d, 6))
    expect(currentMusic()).toBe('blaze')
    expect(srcs.every(s => s.offset === 0 && !s.loop)).toBe(true)
  })

  it('the boss loops within his file for as long as the fight lasts', async () => {
    playMusic('boss')
    await pass(200)
    expect(srcs).toHaveLength(1)
    expect([srcs[0]!.loop, srcs[0]!.loopStart, srcs[0]!.loopEnd]).toEqual([true, ...songs.boss!.loop!])
  })

  it('on a mission his song is ready before he lands: it starts at once', async () => {
    playMusic('blaze')
    await pass(3)
    srcs.length = 0
    playMusic('boss')
    expect(srcs).toHaveLength(1)
    expect(srcs[0]!.at).toBeCloseTo(h.ctx.currentTime + 0.05, 6)
  })

  it('stopped and asked for again, the song goes on at the bar it was stopped in', async () => {
    playMusic('blaze')
    await pass(20)
    const began = srcs[0]!.at
    stopMusic()
    expect(srcs[0]!.stopped).not.toBeNull()
    await pass(5)
    playMusic('blaze')
    await settle()
    const bar = songs.blaze!.bar
    expect(srcs.at(-1)!.offset).toBeCloseTo(Math.floor((120 - began) / bar) * bar, 4)
  })

  it('the intro joins where the picture is', async () => {
    setSongStartHint(() => 12.4)
    playMusic('intro')
    await settle()
    expect(srcs[0]!.offset).toBeCloseTo(12.4, 5)
  })

  it('a song asked for while another still loads takes its place', async () => {
    playMusic('blaze')
    playMusic('boss')
    await pass(1)
    expect(srcs).toHaveLength(1)
    expect(srcs[0]!.loop).toBe(true)
  })

  it('a browser that cannot read the files hears the synth, and is not asked again', async () => {
    fail = true
    playMusic('blaze')
    await pass(2)
    expect(h.synth).toBeGreaterThan(0)
    expect(recordings.recordingsOn()).toBe(false)
    const n = fetches.length
    playMusic('boss')
    await pass(1)
    expect(fetches).toHaveLength(n)
  })

  it('a file that does not come in time leaves the song to the synth', async () => {
    vi.stubGlobal('fetch', () => new Promise(() => {}))
    playMusic('blaze')
    await pass(5)
    expect(h.synth).toBe(0)
    await pass(2)
    expect(h.synth).toBeGreaterThan(0)
    expect(srcs).toHaveLength(0)
  })

  it('stopping leaves nothing running', async () => {
    playMusic('blaze')
    await pass(2)
    stopMusic()
    expect(isMusicRunning()).toBe(false)
    expect(srcs.every(s => s.stopped !== null)).toBe(true)
    const n = srcs.length
    await pass(90)
    expect(srcs).toHaveLength(n)
  })
})

describe('the recorded sounds', () => {
  const NAME: SfxName = 'howl'
  it('one file for all; a sound is one source, cut from it', async () => {
    installSynth()
    loadSfxOverrides()
    await settle()
    expect(fetches).toEqual(['sounds'])
    sfx(NAME, 0.3, 0.5)
    expect(srcs).toHaveLength(1)
    expect([srcs[0]!.offset, srcs[0]!.dur]).toEqual(sounds[NAME])
  })

  it('a strong device keeps the recipes', async () => {
    h.tier = 'strong'
    recordings.__resetRecordings()
    await recordings.loadRecordedSounds()
    expect(fetches).toEqual([])
    expect(recordings.recordedSound(NAME)).toBeNull()
  })
})
