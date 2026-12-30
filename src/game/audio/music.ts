import { audio, audioAllowed } from './engine'
import { getSong, makeOut, playStep, warmSong, playJingleNotes, type Out, type Song, type SongId, type TrackId } from './songs'
import { MUSIC_FILES } from '../assets/overrides'
import { registerHtmlAudio, registerOneShotSource, unregisterHtmlAudio } from '@/use/useAssets'
import { REC_GAIN, fetchSong, keepSongs, loadSong, recordedSong, recordedSound, recordingsOn, type RecordedSong } from './recordings'

export type { TrackId, SongId }

/**
 * ─── Music ───────────────────────────────────────────────────────────────────
 *
 * A lookahead step sequencer on the shared AudioContext, playing the songs in
 * `songs.ts`. Because it runs on the shared context, the ad / pause / mute
 * gates silence it automatically.
 *
 * THE ROTATION. The game asks for music by AREA (`playMusic('hub' | sector |
 * 'boss')`). Outside a boss fight the sequencer does not loop that area's theme
 * forever — a 25-second pulse-wave loop on repeat is what gets the music muted
 * in the first minute. It rotates instead:
 *
 *     area theme  →  "Neon Drift" (synthwave)  →  "Deep Circuit" (lo-fi)  → …
 *
 * moving on at the end of a pass once the current song has played
 * `ROTATE_AFTER_S` (the chip themes play twice, the scored songs once). The
 * rotation position is kept across areas: a song that is playing carries on
 * through a hub → mission change, and only slot 0 follows the area.
 *
 * On every device that is not a strong one the same songs come from recordings
 * (`recordings.ts`), pass by pass on the same clock: see "The recorded songs".
 *
 * A Core Master fight interrupts the rotation with its own song and loops it
 * (skipping the intro on repeats) for as long as the fight lasts.
 */

/** Songs 2 and 3 of the rotation; song 1 is the area's own theme. */
const ROTATION: readonly SongId[] = ['drift', 'circuit']
export const ROTATION_SIZE = ROTATION.length + 1
/** A song keeps playing whole passes until it has run at least this long. */
export const ROTATE_AFTER_S = 45
/** The first music of the session fades in gently rather than arriving at full level. */
export const FIRST_FADE_S = 4
/** Songs that loop and never rotate: the boss fight, and the intro cutscene's
 *  score (scored to the picture, `story/introScript.ts`). */
const OWN_SONG = (id: TrackId | SongId | null): boolean => id === 'boss' || id === 'intro'

/**
 * Where a song should START, in seconds, if not at its top: the intro's score
 * follows the cutscene clock, so music that could only start once the player's
 * first tap unlocked the audio (or that an ad stopped) joins at the shot on
 * screen instead of at bar 1. The cutscene registers it while it plays.
 */
let startHint: ((id: SongId) => number) | null = null
export const setSongStartHint = (fn: ((id: SongId) => number) | null): void => {
  startHint = fn
}

/** Song-to-song handover: the outgoing song's tail fades under the incoming one. */
const HANDOVER_FADE_S = 2.5

/** The song an area plays at a rotation slot. */
export const songFor = (area: TrackId, slot: number): SongId =>
  OWN_SONG(area) ? area : slot % ROTATION_SIZE === 0 ? area : ROTATION[(slot % ROTATION_SIZE) - 1]!

/** Whether a finished pass of a song should hand over to the next one. */
export const shouldRotate = (area: TrackId | null, playing: SongId | null, played: number): boolean =>
  !OWN_SONG(area) && !OWN_SONG(playing) && played >= ROTATE_AFTER_S

/**
 * Whether a request for `area` can leave the current song alone. The same song
 * obviously can; so can a rotation song (slot 1 or 2) when the player moves
 * between non-boss areas — only the area theme is tied to the area.
 */
export const keepsPlaying = (area: TrackId, playing: SongId | null, slot: number): boolean => {
  if (!playing) return false
  if (playing === songFor(area, slot)) return true
  return !OWN_SONG(area) && !OWN_SONG(playing) && slot % ROTATION_SIZE !== 0
}

// ─── Sequencer state ────────────────────────────────────────────────────────

let area: TrackId | null = null
let slot = 0
let playing: SongId | null = null
let song: Song | null = null
let out: Out | null = null
let timer: number | null = null
let nextTime = 0
let stepIdx = 0
/** Seconds the current song has played (drives the rotation). */
let played = 0
/** Where a paused song picks up: the start of the bar it was stopped in. */
let resume: { id: SongId; step: number; played: number } | null = null
let everStarted = false

const retire = (o: Out, at: number, fade: number): void => {
  const g = o.master.gain
  const now = o.ctx.currentTime
  g.cancelScheduledValues(now)
  g.setValueAtTime(Math.max(0.0001, g.value), now)
  if (at > now) g.setValueAtTime(Math.max(0.0001, g.value), at)
  g.setTargetAtTime(0.0001, Math.max(at, now), fade / 4)
  setTimeout(() => o.dispose(), (Math.max(0, at - now) + fade + 0.5) * 1000)
}

const startSong = (id: SongId, at: number | null, fadeIn: number, allowResume: boolean): void => {
  const a = audio()
  if (!a) return
  const s = getSong(id)
  const o = makeOut(a.ctx, a.music, s)
  const t0 = at ?? a.ctx.currentTime + 0.08
  o.master.gain.setValueAtTime(0.0001, a.ctx.currentTime)
  o.master.gain.setValueAtTime(0.0001, t0)
  o.master.gain.exponentialRampToValueAtTime(s.gain, t0 + Math.max(0.03, fadeIn))
  if (allowResume && resume && resume.id === id && !OWN_SONG(id)) {
    stepIdx = resume.step
    played = resume.played
  } else {
    // Join a scored song where the picture is (see `setSongStartHint`).
    const sec = startHint?.(id) ?? 0
    stepIdx = Math.max(0, Math.min(s.steps.length - 1, Math.round(sec / (60 / s.bpm / 4))))
    played = 0
  }
  resume = null
  song = s
  out = o
  playing = id
  nextTime = t0
  if (timer === null) timer = window.setInterval(tick, 30)
  tick()
}

/** The songs that may start next with a player in the middle of a fight: the
 *  next one in the rotation and, on a mission, the boss's. */
export const songsAhead = (a: TrackId | null, at: number): SongId[] =>
  !a || OWN_SONG(a) ? [] : [...(a === 'hub' ? [] : ['boss' as const]), songFor(a, at + 1)]

/** With recordings: fetch those, and have the boss's ready to start. */
const recordAhead = (): void => {
  const ahead = songsAhead(area, slot)
  keepSongs([...ahead, ...(playing ? [playing] : [])])
  for (const id of ahead) {
    if (MUSIC_FILES.has(id)) continue
    if (id === 'boss') void loadSong(id)
    else fetchSong(id)
  }
}

/** A slice of preparing them, and the pause to the next one: done within
 *  about three seconds on a weak phone, so mostly while the mission loads. */
const WARM_MS = 4
const WARM_GAP_MS = 16
let warmTimer: number | null = null

/** Get those songs ready in small slices, so that none of them stalls the
 *  frame it starts in (the boss's used to, as he landed). */
const warmAhead = (): void => {
  if (recordingsOn()) return recordAhead()
  if (warmTimer !== null) return
  warmTimer = window.setTimeout(() => {
    warmTimer = null
    const a = audio()
    if (a && songsAhead(area, slot).some(id => !MUSIC_FILES.has(id) && !warmSong(a.ctx, getSong(id), WARM_MS))) warmAhead()
  }, WARM_GAP_MS)
}

/** The end of a pass: hand over to the next song in the rotation, or repeat. */
const endOfPass = (): void => {
  if (!song || !out) return
  if (shouldRotate(area, playing, played)) {
    slot = (slot + 1) % ROTATION_SIZE
    warmAhead()
    const next = songFor(area ?? 'hub', slot)
    if (MUSIC_FILES.has(next)) {
      stopMusic(0.8)
      begin(next)
      return
    }
    retire(out, nextTime, HANDOVER_FADE_S)
    startSong(next, nextTime, 0.03, false)
    return
  }
  stepIdx = song.loopBar * 16
}

const tick = (): void => {
  const a = audio()
  if (!a || !song || !out) return
  const horizon = a.ctx.currentTime + 0.15
  if (nextTime < a.ctx.currentTime - 0.5) nextTime = a.ctx.currentTime + 0.05 // resumed after a long suspend
  while (nextTime < horizon && song && out) {
    if (stepIdx >= song.steps.length) {
      endOfPass()
      if (timer === null || !song) return
      continue
    }
    const spb = 60 / song.bpm / 4
    playStep(out, song, stepIdx, nextTime, spb)
    nextTime += spb
    played += spb
    stepIdx++
  }
}

// A track asked for before the first gesture waits here. Activation lands on
// pointerup for touch (pointerdown only counts for a mouse), so listen to both.
let pending: TrackId | null = null
let gestureArmed = false
const GESTURES = ['pointerdown', 'pointerup', 'keydown'] as const

const onGesture = (): void => {
  if (!audioAllowed()) return
  for (const g of GESTURES) window.removeEventListener(g, onGesture, true)
  gestureArmed = false
  const id = pending
  pending = null
  if (id) playMusic(id)
}

const startOnGesture = (id: TrackId): void => {
  pending = id
  // (Loading and decoding need no gesture. Not at once: the shell asks for the
  // lab's song on every start, and a moment later for the level's.)
  setTimeout(() => { if (pending === id && recordingsOn() && !MUSIC_FILES.has(id)) void loadSong(songFor(id, slot)) }, 1500)
  if (gestureArmed) return
  gestureArmed = true
  for (const g of GESTURES) window.addEventListener(g, onGesture, true)
}

// ─── The recorded songs ──────────────────────────────────────────────────────
// A pass of a song is one buffer source started at an exact time on the audio
// clock. A rotating song's file rings out after its last note, and the next
// pass (or the next song) starts under that echo, as the synth's does. The boss's
// and the intro's repeat within their file. Everything runs on the shared
// context into the music bus, so the volume and all gates hold as for the synth.

interface Recorded {
  id: SongId
  song: RecordedSong
  gain: GainNode
  srcs: AudioBufferSourceNode[]
  /** When the running pass's first note was (or would have been) due. */
  from: number
  /** Seconds the song will have played when this pass ends. */
  willHave: number
}
let rec: Recorded | null = null
let recTimer: number | null = null
/** The start that waits for its file; a later request takes its place. */
let waiting: object | null = null
/** How long a start may wait for its file before the synth takes it. */
const REC_WAIT_MS = 6000
/** The next pass is set this long before it is due; the next song's samples are
 *  made ready this long before (15 MB: not a minute ahead). */
const REC_AHEAD_S = 1.6
const REC_READY_S = 15

const passSource = (r: Recorded, at: number, offset: number): void => {
  const a = audio()
  if (!a) return
  const src = a.ctx.createBufferSource()
  src.buffer = r.song.buf
  if (r.song.loop) {
    src.loop = true
    src.loopStart = r.song.loop[0]
    src.loopEnd = r.song.loop[1]
  }
  src.connect(r.gain)
  // (Not a one-shot: an ad freezes it with the clock, and it goes on after it.)
  src.start(at, offset)
  r.srcs.push(src)
  src.onended = () => { r.srcs = r.srcs.filter(s => s !== src) }
  r.from = at - offset
}

const playRecording = (id: SongId, s: RecordedSong, at: number | null, fadeIn: number, allowResume: boolean): void => {
  const a = audio()
  if (!a) return
  const now = a.ctx.currentTime
  const t0 = at ?? now + 0.05
  const gain = a.ctx.createGain()
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.setValueAtTime(0.0001, t0)
  gain.gain.exponentialRampToValueAtTime(REC_GAIN, t0 + Math.max(0.005, fadeIn))
  gain.connect(a.music)
  let offset = 0
  let before = 0
  if (allowResume && resume && resume.id === id && !OWN_SONG(id)) {
    offset = Math.min(s.pass - s.bar, (resume.step / 16) * s.bar)
    before = resume.played
  } else offset = Math.max(0, Math.min(s.pass - 0.1, startHint?.(id) ?? 0))
  resume = null
  rec = { id, song: s, gain, srcs: [], from: 0, willHave: before + s.pass - offset }
  playing = id
  passSource(rec, t0, offset)
  if (!s.loop && recTimer === null) recTimer = window.setInterval(recTick, 250)
}

/** The end of a recorded pass comes up: set the next one, or the next song. */
const recTick = (): void => {
  const a = audio()
  if (!a || !rec || rec.song.loop) return
  const r = rec
  const end = r.from + r.song.pass
  const left = end - a.ctx.currentTime
  if (left > REC_READY_S) return
  const next = shouldRotate(area, r.id, r.willHave) ? songFor(area ?? 'hub', slot + 1) : null
  const ready = next && !MUSIC_FILES.has(next) ? recordedSong(next) : null
  if (next && !ready && !MUSIC_FILES.has(next)) void loadSong(next)
  if (left > REC_AHEAD_S) return
  if (next && ready) {
    slot = (slot + 1) % ROTATION_SIZE
    const old = r
    // (Its echo rings on under the new song.)
    setTimeout(() => old.gain.disconnect(), (left + 4) * 1000)
    playRecording(next, ready, Math.max(end, a.ctx.currentTime + 0.02), 0.005, false)
    warmAhead()
    return
  }
  // A drop-in file starts by itself; a song that is not there yet gives this one another pass.
  if (next && MUSIC_FILES.has(next)) {
    slot = (slot + 1) % ROTATION_SIZE
    stopMusic(0.8)
    begin(next)
    return
  }
  r.willHave += r.song.pass
  passSource(r, Math.max(end, a.ctx.currentTime + 0.02), 0)
}

/** Start a song from its recording, as soon as that is there. False: compose it. */
const beginRecording = (id: SongId, fadeIn: number): boolean => {
  if (!recordingsOn()) return false
  const have = recordedSong(id)
  if (have) {
    playRecording(id, have, null, fadeIn, true)
    return true
  }
  playing = id
  const mine = (waiting = {})
  const go = (s: RecordedSong | null): void => {
    if (waiting !== mine) return
    waiting = null
    clearTimeout(late)
    if (s) playRecording(id, s, null, fadeIn, true)
    else startSong(id, null, fadeIn, true)
  }
  const late = window.setTimeout(() => go(null), REC_WAIT_MS)
  void loadSong(id).then(go)
  return true
}

const stopRecording = (fade: number): void => {
  waiting = null
  if (recTimer !== null) clearInterval(recTimer)
  recTimer = null
  const a = audio()
  const r = rec
  rec = null
  if (!r) return
  if (a) {
    const t = a.ctx.currentTime
    // Where it is: at the top if it has not begun, near the end of the last pass
    // if only the next one has not.
    const early = t < r.from
    const pos = !early ? t - r.from : r.srcs.length > 1 ? r.song.pass + t - r.from : 0
    const bars = Math.max(0, Math.floor(Math.min(pos, r.song.pass - 0.01) / r.song.bar))
    resume = { id: r.id, step: bars * 16, played: Math.max(0, r.willHave - (early ? 2 : 1) * r.song.pass + bars * r.song.bar) }
    const g = r.gain.gain
    g.cancelScheduledValues(t)
    g.setValueAtTime(Math.max(0.0001, g.value), t)
    g.setTargetAtTime(0.0001, t, fade / 4)
    for (const s of r.srcs) try { s.stop(t + fade + 0.3) } catch { /* over */ }
  }
  setTimeout(() => r.gain.disconnect(), (fade + 0.5) * 1000)
}

// ─── Drop-in music files ─────────────────────────────────────────────────────
// public/audio/music/<song id>.ogg replaces that composed song, and
// victory / defeat.ogg the jingles (see `game/assets/overrides.ts`). A file
// STREAMS through a media element, routed into the same music bus as the
// synth, so the volume, the platform mute and the ad / pause gates apply to
// it unchanged; it is also registered with the suspend registry, which pauses
// the element itself under an ad. In the rotation a file plays whole passes
// like a composed song does, then hands over.

/** Drop-ins are mastered far hotter than the synth voices. */
const FILE_GAIN = 0.35
let fileEl: HTMLAudioElement | null = null
let fileGain: GainNode | null = null

const startFile = (url: string, loop: boolean, fadeIn = 0.35): { el: HTMLAudioElement; gain: GainNode } | null => {
  const a = audio()
  if (!a) return null
  const el = new Audio(url)
  el.loop = loop
  el.preload = 'auto'
  const g = a.ctx.createGain()
  g.gain.setValueAtTime(0.0001, a.ctx.currentTime)
  g.gain.exponentialRampToValueAtTime(FILE_GAIN, a.ctx.currentTime + fadeIn)
  a.ctx.createMediaElementSource(el).connect(g).connect(a.music)
  registerHtmlAudio(el)
  el.play().catch(() => { /* blocked or failed — the gates retry the start */ })
  return { el, gain: g }
}

const stopFile = (el: HTMLAudioElement, g: GainNode, fade: number): void => {
  const a = audio()
  if (a) {
    g.gain.cancelScheduledValues(a.ctx.currentTime)
    g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), a.ctx.currentTime)
    g.gain.exponentialRampToValueAtTime(0.0001, a.ctx.currentTime + fade)
  }
  setTimeout(() => {
    el.pause()
    unregisterHtmlAudio(el)
    g.disconnect()
  }, (fade + 0.05) * 1000)
}

const startFileSong = (id: SongId, url: string, fadeIn: number): boolean => {
  const rotating = !OWN_SONG(id)
  const f = startFile(url, !rotating, fadeIn)
  if (!f) return false
  // A scored file joins where the picture is, like the composed score.
  const sec = startHint?.(id) ?? 0
  if (sec > 0) f.el.currentTime = sec
  playing = id
  fileEl = f.el
  fileGain = f.gain
  if (rotating) {
    let filePlayed = 0
    f.el.addEventListener('ended', () => {
      if (fileEl !== f.el) return
      filePlayed += Number.isFinite(f.el.duration) ? f.el.duration : 0
      if (shouldRotate(area, playing, filePlayed)) {
        slot = (slot + 1) % ROTATION_SIZE
        stopMusic(0.05)
        begin(songFor(area ?? 'hub', slot))
      } else {
        f.el.currentTime = 0
        f.el.play().catch(() => { /* the gates retry */ })
      }
    })
  }
  return true
}

/** Start a song from a file if one was dropped in, else compose it. */
const begin = (id: SongId): void => {
  // The intro's score opens on a hit: no gentle first-of-session fade.
  const fadeIn = id === 'intro' ? 0.04 : everStarted ? 0.35 : FIRST_FADE_S
  everStarted = true
  const url = MUSIC_FILES.get(id)
  if (url && startFileSong(id, url, fadeIn)) return
  if (beginRecording(id, fadeIn)) return
  startSong(id, null, fadeIn, true)
}

/** Ask for an area's music. Leaves a song alone that may keep playing (see `keepsPlaying`). */
export const playMusic = (id: TrackId): void => {
  const a = audio()
  if (!a) {
    startOnGesture(id)
    return
  }
  area = id
  if (!(isMusicRunning() && keepsPlaying(id, playing, slot))) {
    stopMusic(0.15)
    begin(songFor(id, slot))
  }
  // (After the song itself: with recordings the first file asked for is its own.)
  warmAhead()
}

/** Stop with a short fade. A rotation song picks up at the same bar next time. */
export const stopMusic = (fade = 0.25): void => {
  pending = null
  if (timer !== null) {
    clearInterval(timer)
    timer = null
  }
  const a = audio()
  if (out && a) retire(out, a.ctx.currentTime, fade)
  if (song && playing) resume = { id: playing, step: Math.floor(stepIdx / 16) * 16, played }
  out = null
  song = null
  stopRecording(fade)
  if (fileEl && fileGain) stopFile(fileEl, fileGain, fade)
  fileEl = null
  fileGain = null
  playing = null
}

export const isMusicRunning = (): boolean => timer !== null || fileEl !== null || rec !== null || waiting !== null
/** The song playing now (an area theme, `drift`, `circuit` or `boss`). */
export const currentMusic = (): SongId | null => playing

/** Test seam: the rotation from its top. */
export const __resetMusic = (): void => { stopMusic(0); area = null; slot = 0; resume = null }

/** Short fanfares (not looped). */
export const playJingle = (kind: 'victory' | 'defeat'): void => {
  const a = audio()
  if (!a) return
  stopMusic(0.1)
  const url = MUSIC_FILES.get(kind)
  if (url) {
    const f = startFile(url, false)
    if (f) f.el.addEventListener('ended', () => stopFile(f.el, f.gain, 0.05), { once: true })
    return
  }
  const r = recordedSound(kind)
  if (r) {
    const src = a.ctx.createBufferSource()
    const g = a.ctx.createGain()
    src.buffer = r.buf
    g.gain.value = REC_GAIN
    src.connect(g).connect(a.music)
    src.start(0, r.at, r.dur)
    registerOneShotSource(src)
    return
  }
  const o = playJingleNotes(a.ctx, a.music, kind)
  setTimeout(() => o.dispose(), 2500)
}
