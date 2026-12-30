import { audio, audioAllowed } from './engine'
import { MUSIC_FILES } from '../assets/overrides'
import { deviceTier } from '../engine/sceneTier'
import { registerOneShotSource } from '@/use/useAssets'

/**
 * ─── Music ───────────────────────────────────────────────────────────────────
 *
 * Two recorded pieces, sixty seconds each: `play` for the normal castles, `boss`
 * for the king's (every fifth). They are composed in `tools/music/songs`,
 * rendered with sampled instruments (`pnpm music:render`), chosen in the sound
 * lab (`pnpm sfx:lab`) and live in `public/audio/music`.
 *
 * THE LOOP HAS NO SEAM. `<audio loop>` leaves a gap of some milliseconds at
 * every turn, and an mp3 begins with a little silence that only some browsers
 * cut off. So a file holds `LEAD_S` of the piece's end before its beginning and
 * as much of its beginning after its end, and the sample-exact loop of a buffer
 * source turns inside that: wherever the points land, the music is the same.
 *
 * Everything runs on the shared context into the music bus, so the volume, the
 * mutes and the ad / pause gates hold without a word here.
 */
export type TrackId = 'play' | 'boss'

export const LEAD_S = 0.25
export const LOOP_S = 60
/** The pieces are mastered to -16 LUFS; this sets them under the blows. */
const MUSIC_GAIN = 2
/** The first music of a session comes in gently. */
const FIRST_FADE_S = 2.5
const FADE_S = 0.6

interface Playing { id: TrackId; src: AudioBufferSourceNode; gain: GainNode; at: number; offset: number }
let now: Playing | null = null
/** What was asked for last: a file that arrives late starts only if it is still wanted. */
let wanted: TrackId | null = null
let everStarted = false
/** Where a stopped piece goes on. */
let resume: { id: TrackId; offset: number } | null = null

// ─── The files ───────────────────────────────────────────────────────────────

/** Twenty megabytes a piece at full rate: a weak phone takes it at a lower one. */
const RATE = (): number => (deviceTier() === 'strong' ? 44100 : 32000)
let decoder: OfflineAudioContext | null = null
const decode = (data: ArrayBuffer): Promise<AudioBuffer> => {
  const Offline = window.OfflineAudioContext
    ?? (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext
  if (!Offline) return Promise.reject(new Error('no OfflineAudioContext'))
  // (An offline context needs no gesture, and hands the sound over at its own rate.)
  decoder ??= new Offline(2, 1, RATE())
  return new Promise((ok, fail) => { void decoder!.decodeAudioData(data, ok, fail)?.then?.(ok, fail) })
}

/** Only the piece that plays (or is about to) is kept. */
let kept: { id: TrackId; buf: Promise<AudioBuffer | null> } | null = null
const load = (id: TrackId): Promise<AudioBuffer | null> => {
  if (kept?.id === id) return kept.buf
  const url = MUSIC_FILES.get(id)
  const buf: Promise<AudioBuffer | null> = !url ? Promise.resolve(null) : fetch(url)
    .then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then(decode)
    .catch((e: unknown) => {
      console.warn(`[music] "${id}" could not be loaded`, e)
      if (kept?.id === id) kept = null // asked for again with the next castle
      return null
    })
  kept = { id, buf }
  return buf
}

// ─── Playing ─────────────────────────────────────────────────────────────────

const retire = (p: Playing, fade: number): void => {
  const a = audio()
  if (a) {
    const t = a.ctx.currentTime
    resume = { id: p.id, offset: (p.offset + Math.max(0, t - p.at)) % LOOP_S }
    p.gain.gain.cancelScheduledValues(t)
    p.gain.gain.setValueAtTime(Math.max(0.0001, p.gain.gain.value), t)
    p.gain.gain.exponentialRampToValueAtTime(0.0001, t + fade)
    try { p.src.stop(t + fade) } catch { /* over */ }
  } else {
    try { p.src.stop() } catch { /* over */ }
  }
  p.src.onended = () => p.gain.disconnect()
}

const start = (id: TrackId, buf: AudioBuffer): void => {
  const a = audio()
  if (!a) return
  const t = a.ctx.currentTime + 0.03
  if (now) retire(now, FADE_S)
  const offset = resume?.id === id ? resume.offset : 0
  const src = a.ctx.createBufferSource()
  src.buffer = buf
  src.loop = true
  src.loopStart = LEAD_S
  src.loopEnd = LEAD_S + LOOP_S
  const gain = a.ctx.createGain()
  gain.gain.setValueAtTime(0.0001, t)
  gain.gain.exponentialRampToValueAtTime(MUSIC_GAIN, t + (everStarted ? FADE_S : FIRST_FADE_S))
  everStarted = true
  src.connect(gain).connect(a.music)
  src.start(t, LEAD_S + offset)
  now = { id, src, gain, at: t, offset }
}

// A piece asked for before the first gesture waits here. Activation lands on
// pointerup for touch (pointerdown only counts for a mouse), so listen to both.
let gestureArmed = false
const GESTURES = ['pointerdown', 'pointerup', 'keydown'] as const
const onGesture = (): void => {
  if (!audioAllowed()) return
  for (const g of GESTURES) window.removeEventListener(g, onGesture, true)
  gestureArmed = false
  if (wanted) playMusic(wanted)
}
/** The file may come before the gesture, but not before the game's own code. */
const EARLY_LOAD_MS = 1500
const startOnGesture = (id: TrackId): void => {
  setTimeout(() => { if (wanted === id) void load(id) }, EARLY_LOAD_MS)
  if (gestureArmed) return
  gestureArmed = true
  for (const g of GESTURES) window.addEventListener(g, onGesture, true)
}

/** Play a piece: at once if it is there, else when its file is. The one before it goes on until then. */
export const playMusic = (id: TrackId): void => {
  wanted = id
  if (now?.id === id) return
  if (!audio()) { startOnGesture(id); return }
  void load(id).then((buf) => { if (buf && wanted === id && now?.id !== id) start(id, buf) })
}

/** Stop with a short fade. The same piece goes on from there next time. */
export const stopMusic = (fade = 0.25): void => {
  wanted = null
  if (now) retire(now, fade)
  now = null
}

export const isMusicRunning = (): boolean => now !== null
export const currentMusic = (): TrackId | null => now?.id ?? null

/** Test seam: as at the start of a session. */
export const __resetMusic = (): void => { stopMusic(0.01); resume = null; kept = null; everStarted = false; stings.clear() }

// ─── The two closing pieces ──────────────────────────────────────────────────

export type StingId = 'victory' | 'defeat'
const stings = new Map<StingId, Promise<AudioBuffer | null>>()
/** Fetched once the battle runs (`loadStings`), so that they are there when it ends. */
export const loadStings = (): void => {
  for (const id of ['victory', 'defeat'] as const) {
    const url = MUSIC_FILES.get(id)
    if (stings.has(id) || !url) continue
    stings.set(id, fetch(url).then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`)))).then(decode).catch(() => { stings.delete(id); return null }))
  }
}

/** A closing piece over the battle's end: the music makes room and comes back under its last notes. */
export const playJingle = (id: StingId): void => {
  loadStings()
  void stings.get(id)?.then((buf) => {
    const a = audio()
    if (!a || !buf || a.ctx.state !== 'running') return
    const t = a.ctx.currentTime
    const src = a.ctx.createBufferSource()
    const g = a.ctx.createGain()
    src.buffer = buf
    g.gain.value = MUSIC_GAIN
    src.connect(g).connect(a.sting)
    src.start(t + 0.05)
    registerOneShotSource(src)
    const track = now
    if (!track) return
    const v = track.gain.gain
    const back = t + Math.max(1, buf.duration - 2)
    v.cancelScheduledValues(t)
    v.setValueAtTime(Math.max(0.0001, v.value), t)
    v.exponentialRampToValueAtTime(0.0001, t + 0.3)
    v.setValueAtTime(0.0001, back)
    v.exponentialRampToValueAtTime(MUSIC_GAIN, back + 2)
  })
}
