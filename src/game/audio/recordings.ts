import table from './recordings.json'
import type { SongId } from './songs'
import { deviceTier } from '../engine/sceneTier'
import { perfFlag } from '@/use/perfVariants'
import { servedPath } from '@/utils/servedPath'

/**
 * ─── The recorded score and sounds ───────────────────────────────────────────
 *
 * Medium, weak and very weak devices do not synthesize (owner, 2026-12-30): the
 * notes of a song and their echo took 80 ms of every second on a weak phone's
 * audio thread, and starting them 10 to 13 ms of every picture's work (trace
 * 3.4.3). `pnpm audio:record` plays the very same songs and recipes once into
 * .ogg files, at the synth's own level; here each file is loaded once, decoded
 * off the main thread and kept as samples.
 *
 * A strong device keeps the synth, and so does everyone whose browser cannot
 * read a file, or while one is still on its way. `?perf=synth-legacy`: no files.
 */
interface Table {
  songs: Record<string, { v: string; pass: number; bar: number; loop?: number[] }>
  sounds: Record<string, number[]>
  soundsV: string
  level: number
  rate: number
}
const T = table as unknown as Table

const LEGACY = perfFlag('synth-legacy')
/** A browser that could not read one file is asked for no other. */
let broken = false
/** Does this device play the files? (Its tier may still change in play.) */
export const recordingsOn = (): boolean => !LEGACY && !broken && deviceTier() !== 'strong'

/** What a recorded song's own level is turned up by, to be as loud as the synth's. */
export const REC_GAIN = 1 / T.level

export interface RecordedSong {
  buf: AudioBuffer
  /** One pass, and one bar (s). */
  pass: number
  bar: number
  /** The part that repeats, for a song that loops within its file (s). */
  loop: readonly [number, number] | null
}
export const songTimes = (id: SongId): { pass: number; bar: number; loop: readonly [number, number] | null } | null => {
  const t = T.songs[id]
  return t ? { pass: t.pass, bar: t.bar, loop: t.loop ? [t.loop[0]!, t.loop[1]!] : null } : null
}

let decoder: OfflineAudioContext | null = null
const decode = (data: ArrayBuffer): Promise<AudioBuffer> => {
  const Offline = window.OfflineAudioContext
    ?? (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext
  // (Needs no gesture; and its rate is the files': nothing is stretched, and a
  // minute of music takes 15 MB instead of 22.)
  decoder ??= new Offline(2, 1, T.rate)
  // Older Safari knows only the callbacks.
  return new Promise((ok, fail) => { void decoder!.decodeAudioData(data, ok, fail)?.then?.(ok, fail) })
}
const url = (name: string, v: string): string => servedPath(`${import.meta.env.BASE_URL}audio/rec/${name}.ogg?v=${v}`)

/** The files as they came: each is fetched once, however often it is decoded. */
const bytes = new Map<string, Promise<ArrayBuffer>>()
const fetched = (name: string, v: string): Promise<ArrayBuffer> => {
  let p = bytes.get(name)
  if (!p) {
    p = fetch(url(name, v)).then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`))))
    // A line that broke off may be asked again.
    p.catch(() => bytes.delete(name))
    bytes.set(name, p)
  }
  return p
}

const songs = new Map<SongId, RecordedSong>()
const underway = new Map<SongId, Promise<RecordedSong | null>>()

/** A song that can start at once. */
export const recordedSong = (id: SongId): RecordedSong | null => songs.get(id) ?? null

/** Fetch and decode a song; null if it cannot be had (then the synth plays). */
export const loadSong = (id: SongId): Promise<RecordedSong | null> => {
  const have = songs.get(id)
  if (have) return Promise.resolve(have)
  const busy = underway.get(id)
  if (busy) return busy
  const t = T.songs[id]
  if (!t || !recordingsOn()) return Promise.resolve(null)
  const p = fetched(id, t.v)
    .then(data => decode(data.slice(0)).catch((e: unknown) => { broken = true; throw e }))
    .then((buf): RecordedSong => {
      const s = { buf, ...songTimes(id)! }
      songs.set(id, s)
      return s
    })
    .catch((e: unknown) => {
      console.warn(`[music] the recording of "${id}" could not be played — composing it`, e)
      return null
    })
    .finally(() => underway.delete(id))
  underway.set(id, p)
  return p
}

/** Only fetch it: it will be wanted, but not yet its 15 MB of samples. */
export const fetchSong = (id: SongId): void => {
  const t = T.songs[id]
  if (t && recordingsOn()) fetched(id, t.v).catch(() => { /* asked again when it is wanted */ })
}

/** Let go of the samples of all songs but these. */
export const keepSongs = (ids: readonly SongId[]): void => {
  for (const id of songs.keys()) if (!ids.includes(id)) songs.delete(id)
}

// ─── The sounds ─────────────────────────────────────────────────────────────

let soundBuf: AudioBuffer | null = null
let soundsAsked = false
/** All synthesized sounds are ONE file, asked for once the first scene is up. */
export const loadRecordedSounds = (): Promise<void> => {
  if (soundsAsked || !T.soundsV || !recordingsOn()) return Promise.resolve()
  soundsAsked = true
  return fetched('sounds', T.soundsV)
    .then(data => decode(data).catch((e: unknown) => { broken = true; throw e }))
    .then((b) => { soundBuf = b })
    .catch((e: unknown) => { console.warn('[sfx] the recorded sounds could not be played — keeping the synth', e) })
    .finally(() => bytes.delete('sounds'))
}

export interface RecordedSound { buf: AudioBuffer; at: number; dur: number }
/** A sound's (or jingle's) place in the file, once that is there. */
export const recordedSound = (name: string): RecordedSound | null => {
  const s = T.sounds[name]
  return soundBuf && s && recordingsOn() ? { buf: soundBuf, at: s[0]!, dur: s[1]! } : null
}

/** Test seam. */
export const __resetRecordings = (): void => {
  broken = false; soundBuf = null; soundsAsked = false
  songs.clear(); underway.clear(); bytes.clear()
}
