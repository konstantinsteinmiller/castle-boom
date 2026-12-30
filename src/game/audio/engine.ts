import { watch } from 'vue'
import { getAudioContext, isAudioSuspended, audioUnlocked } from '@/use/useAssets'
import useUser, { playerMuted } from '@/use/useUser'
import { isMobileAudioMuted } from '@/use/useMobileAudioMute'
import { isPlatformAudioMuted } from '@/use/useGamePauseAudio'

/**
 * ─── Audio graph ─────────────────────────────────────────────────────────────
 *
 * Everything the game plays runs on the one shared AudioContext
 * (`useAssets.getAudioContext`). That is what makes the ad / pause / platform
 * mute guarantees hold for free: those gates suspend the context, and a
 * suspended context stops every source and freezes the music clock.
 *
 *   effects ─► sfxBus ─► sfxTone (low-pass) ────────┐
 *   closing pieces ─► stingBus ─────────────────────┼─► master (compressor) ─► limiter ─► destination
 *   music ─► musicBus ─► mood (low-pass) ─► duck ───┘
 *
 * The music ducks under a falling castle (`duckMusic`) and moves behind a wall
 * while a panel is open (`setMusicMood`); the closing pieces have their own bus
 * at the music's volume, so neither touches them. The limiter after the
 * compressor catches what a pile-up still spikes.
 */

let ctx: AudioContext | null = null
let master: DynamicsCompressorNode | null = null
let sfxBus: GainNode | null = null
let musicBus: GainNode | null = null
let stingBus: GainNode | null = null
let mood: BiquadFilterNode | null = null
let moodClosed = false
let duck: GainNode | null = null
let duckUntil = 0
let noiseBuf: AudioBuffer | null = null
const pulseWaves = new Map<number, PeriodicWave>()
let watching = false

export const SFX_BASE = 0.32
export const MUSIC_BASE = 0.2
/** How far the music drops under a falling castle. */
export const DUCK_DB = 7
/** The SFX bus's top end (Hz): air stays, hiss goes. */
export const SFX_TOP_HZ = 14000
/** The music's top end (Hz) in a battle, and behind an open panel. */
export const MOOD_OPEN_HZ = 20000
export const MOOD_CLOSED_HZ = 750

/** False until audio may start (see `audioUnlocked`). */
export const audioAllowed = audioUnlocked

/**
 * The graph, created lazily on first use. It hands out nothing until audio is
 * unlocked, so no voice ever starts on a context the autoplay policy would
 * refuse (each refusal is a console warning).
 */
export interface AudioGraph { ctx: AudioContext; sfx: GainNode; music: GainNode; sting: GainNode }

export const audio = (): AudioGraph | null => {
  if (ctx && sfxBus && musicBus && stingBus) return audioUnlocked() ? { ctx, sfx: sfxBus, music: musicBus, sting: stingBus } : null
  const c = getAudioContext()
  if (!c) return null
  ctx = c
  master = c.createDynamicsCompressor()
  master.threshold.value = -14
  master.knee.value = 12
  master.ratio.value = 4
  master.attack.value = 0.003
  master.release.value = 0.2
  const limiter = c.createDynamicsCompressor()
  limiter.threshold.value = -1.5
  limiter.knee.value = 0
  limiter.ratio.value = 20
  limiter.attack.value = 0.001
  limiter.release.value = 0.1
  master.connect(limiter).connect(c.destination)
  sfxBus = c.createGain()
  const tone = c.createBiquadFilter()
  tone.type = 'lowpass'
  tone.frequency.value = SFX_TOP_HZ
  tone.Q.value = 0.5
  sfxBus.connect(tone).connect(master)
  stingBus = c.createGain()
  stingBus.connect(master)
  musicBus = c.createGain()
  duck = c.createGain()
  mood = c.createBiquadFilter()
  mood.type = 'lowpass'
  mood.frequency.value = moodClosed ? MOOD_CLOSED_HZ : MOOD_OPEN_HZ
  mood.Q.value = 0.5
  musicBus.connect(mood).connect(duck).connect(master)
  applyVolumes()
  if (!watching) {
    watching = true
    const { userSoundVolume, userMusicVolume } = useUser()
    watch([userSoundVolume, userMusicVolume, isMobileAudioMuted, isPlatformAudioMuted, playerMuted], applyVolumes)
  }
  return audioUnlocked() ? { ctx: c, sfx: sfxBus, music: musicBus, sting: stingBus } : null
}

/**
 * Duck the music for `seconds` (a castle comes down): down DUCK_DB in 50 ms,
 * back over 400 ms once the last overlapping duck has ended.
 */
export const duckMusic = (seconds: number): void => {
  if (!ctx || !duck) return
  const t = ctx.currentTime
  const low = Math.pow(10, -DUCK_DB / 20)
  const until = Math.max(t + 0.05, t + Math.max(0, seconds))
  const g = duck.gain
  if (t >= duckUntil) {
    g.cancelScheduledValues(t)
    g.setValueAtTime(g.value, t)
    g.linearRampToValueAtTime(low, t + 0.05)
  }
  if (until > duckUntil) {
    duckUntil = until
    g.cancelScheduledValues(t + 0.05)
    g.setValueAtTime(low, until)
    g.linearRampToValueAtTime(1, until + 0.4)
  }
}

/** Behind an open panel the music is heard as through a wall. */
export const setMusicMood = (closed: boolean): void => {
  if (moodClosed === closed) return
  moodClosed = closed
  if (ctx && mood) mood.frequency.setTargetAtTime(closed ? MOOD_CLOSED_HZ : MOOD_OPEN_HZ, ctx.currentTime, closed ? 0.12 : 0.3)
}

const applyVolumes = (): void => {
  if (!ctx || !sfxBus || !musicBus) return
  const { userSoundVolume, userMusicVolume } = useUser()
  const muted = isMobileAudioMuted.value || isPlatformAudioMuted.value || playerMuted.value
  const t = ctx.currentTime
  sfxBus.gain.setTargetAtTime(muted ? 0 : SFX_BASE * (userSoundVolume.value ?? 0.7), t, 0.02)
  stingBus?.gain.setTargetAtTime(muted ? 0 : MUSIC_BASE * (userMusicVolume.value ?? 0.6), t, 0.05)
  musicBus.gain.setTargetAtTime(muted ? 0 : MUSIC_BASE * (userMusicVolume.value ?? 0.6), t, 0.05)
}

/** White noise, 1 s, shared by every noise voice. */
export const noise = (): AudioBuffer | null => {
  if (noiseBuf) return noiseBuf
  const a = audio()
  if (!a) return null
  const len = a.ctx.sampleRate
  noiseBuf = a.ctx.createBuffer(1, len, a.ctx.sampleRate)
  const d = noiseBuf.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
  return noiseBuf
}

/** Band-limited pulse wave with the given duty (0.125 / 0.25 / 0.5 — the
 *  classic console channel's three timbres). */
export const pulse = (duty: number): PeriodicWave | null => {
  const hit = pulseWaves.get(duty)
  if (hit) return hit
  const a = audio()
  if (!a) return null
  const N = 48
  const real = new Float32Array(N)
  const imag = new Float32Array(N)
  for (let n = 1; n < N; n++) {
    real[n] = Math.sin(2 * Math.PI * n * duty) / (n * Math.PI)
    imag[n] = (1 - Math.cos(2 * Math.PI * n * duty)) / (n * Math.PI)
  }
  const w = a.ctx.createPeriodicWave(real, imag)
  pulseWaves.set(duty, w)
  return w
}

export const canPlay = (): boolean =>
  !isAudioSuspended() && !isMobileAudioMuted.value && !isPlatformAudioMuted.value

export const midiHz = (m: number): number => 440 * Math.pow(2, (m - 69) / 12)
