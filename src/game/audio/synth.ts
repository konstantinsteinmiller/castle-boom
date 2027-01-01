import { registerOneShotSource } from '@/use/useAssets'
import { audio, canPlay, noise, pulse, midiHz, duckMusic } from './engine'
import { setSfxPlayer, type SfxName } from './sfx'
import { SFX_FILES } from '../assets/overrides'
import { cheers } from '../battle/cheerOn'
import { dragon } from '../data/dragon'

/**
 * ─── The sounds ──────────────────────────────────────────────────────────────
 *
 * Every effect is a recording, chosen in the sound lab (`pnpm sfx:lab`) and kept
 * in `public/audio/sfx`. The recipes here are what is heard until its file has
 * landed, or if it never does: filtered noise for powder, stone and fire, sines
 * and triangles for the weight under them.
 *
 * Every source is registered with `registerOneShotSource`, so an ad or a
 * platform mute hard-stops in-flight sounds (the suspend gate alone would only
 * freeze them).
 */

type Wave = 'p12' | 'p25' | 'p50' | 'tri' | 'saw' | 'sine'

interface ToneOpts {
  wave: Wave
  f0: number
  f1?: number
  dur: number
  vol: number
  at?: number
  attack?: number
  exp?: boolean
  vib?: number
  vibRate?: number
  pan?: number
}

let busOut: GainNode | null = null
const panners: StereoPannerNode[] = []
/** A muffled sound's low-pass (see `play`): while its recipe runs, every
 *  voice routes through it on its way to the sfx bus. */
let route: BiquadFilterNode | null = null
/** The current recipe's pitch factor (see `VARY`): every voice it starts is
 *  tuned by it. 1 outside `play`. */
let pitch = 1

const out = (pan: number): AudioNode | null => {
  const a = audio()
  if (!a) return null
  if (!busOut) busOut = a.sfx
  const bus = route ?? a.sfx
  if (!pan || !('createStereoPanner' in a.ctx)) return bus
  const p = a.ctx.createStereoPanner()
  p.pan.value = pan
  p.connect(bus)
  panners.push(p)
  if (panners.length > 64) panners.shift()?.disconnect()
  return p
}

const tone = (o: ToneOpts): void => {
  const a = audio()
  if (!a) return
  const dest = out(o.pan ?? 0)
  if (!dest) return
  const t = a.ctx.currentTime + (o.at ?? 0)
  const osc = a.ctx.createOscillator()
  if (o.wave === 'tri') osc.type = 'triangle'
  else if (o.wave === 'saw') osc.type = 'sawtooth'
  else if (o.wave === 'sine') osc.type = 'sine'
  else {
    const w = pulse(o.wave === 'p12' ? 0.125 : o.wave === 'p25' ? 0.25 : 0.5)
    if (w) osc.setPeriodicWave(w)
  }
  osc.frequency.setValueAtTime(o.f0 * pitch, t)
  if (o.f1 !== undefined) {
    if (o.exp !== false) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1 * pitch), t + o.dur)
    else osc.frequency.linearRampToValueAtTime(o.f1 * pitch, t + o.dur)
  }
  if (o.vib) {
    const lfo = a.ctx.createOscillator()
    const lg = a.ctx.createGain()
    lfo.frequency.value = o.vibRate ?? 14
    lg.gain.value = o.vib
    lfo.connect(lg).connect(osc.frequency)
    lfo.start(t)
    lfo.stop(t + o.dur + 0.05)
  }
  const g = a.ctx.createGain()
  const atk = o.attack ?? 0.004
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(o.vol, t + atk)
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur)
  osc.connect(g).connect(dest)
  osc.start(t)
  osc.stop(t + o.dur + 0.02)
  registerOneShotSource(osc)
}

interface NoiseOpts {
  dur: number
  vol: number
  type?: BiquadFilterType
  f0?: number
  f1?: number
  q?: number
  at?: number
  pan?: number
}

const burst = (o: NoiseOpts): void => {
  const a = audio()
  const buf = noise()
  if (!a || !buf) return
  const dest = out(o.pan ?? 0)
  if (!dest) return
  const t = a.ctx.currentTime + (o.at ?? 0)
  const src = a.ctx.createBufferSource()
  src.buffer = buf
  src.loop = true
  const f = a.ctx.createBiquadFilter()
  f.type = o.type ?? 'lowpass'
  f.Q.value = o.q ?? 0.8
  f.frequency.setValueAtTime((o.f0 ?? 4000) * pitch, t)
  if (o.f1 !== undefined) f.frequency.exponentialRampToValueAtTime(Math.max(40, o.f1 * pitch), t + o.dur)
  const g = a.ctx.createGain()
  g.gain.setValueAtTime(o.vol, t)
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur)
  src.connect(f).connect(g).connect(dest)
  src.start(t, Math.random() * 0.5)
  src.stop(t + o.dur + 0.02)
  registerOneShotSource(src)
}

/** Quick note run (MIDI numbers), e.g. pickups and fanfares. */
const arp = (notes: number[], step: number, wave: Wave, vol: number, len = step * 1.4, at = 0, pan = 0): void => {
  notes.forEach((n, i) => tone({ wave, f0: midiHz(n), dur: len, vol, at: at + i * step, pan }))
}

// Voice limiting: the same sound can only retrigger every `gap` seconds.
const lastAt = new Map<string, number>()
const GAP: Partial<Record<SfxName, number>> = {
  // A volley and what they bring down: a clatter, never a machine gun.
  brickFall: 0.045, thud: 0.06, wallHit: 0.05, crumble: 0.12, cannon: 0.05, cannonFar: 0.09, creak: 0.35, rumble: 0.5,
  wail: 0.14, fireball: 0.09, iceCast: 0.09, ouch: 0.16, fireHit: 0.1, iceHit: 0.1, charge: 0.2, dragonPeep: 0.3, dragonRoar: 0.5, dragonFire: 0.6, wingBeat: 0.12, bigFall: 0.5, uiClick: 0.03, coins: 0.2
}

/**
 * The sounds heard dozens of times a minute get a small random pitch (±4 %)
 * and level (±10 %) each time, so a volley is not one sample on repeat.
 */
const VARY: ReadonlySet<SfxName> = new Set<SfxName>([
  'brickFall', 'thud', 'wallHit', 'crumble', 'cannon', 'cannonFar', 'wail', 'creak', 'fireball', 'wingBeat', 'dragonPeep'
])

/** The big stings: the music steps back under them (seconds). */
const DUCK_FOR: Partial<Record<SfxName, number>> = { dragonRoar: 1.2, dragonFire: 1.6, bigFall: 2.6, rumble: 1, horn: 0.8 }

/** The loudest hits, trimmed 2–3 dB under the frequent ones (#114 mix pass). */
const TRIM: Partial<Record<SfxName, number>> = { wallHit: 0.85, bigFall: 0.9, uiClick: 1.35, uiOpen: 1.35, uiClose: 1.35, denied: 1.3 }

/**
 * At most this many sounds start in any `CAP_WINDOW` seconds. A wall that comes
 * down throws bricks, dust and soldiers at once; past the cap the frequent small
 * sounds are dropped, never the rare important ones (`NEVER_DROP`).
 */
const CAP = 24
const CAP_WINDOW = 0.25
const recent: number[] = []
const NEVER_DROP: ReadonlySet<SfxName> = new Set<SfxName>([
  'hurray', 'dragonRoar', 'dragonFire', 'cannon', 'wallHit', 'bigFall', 'horn', 'fortHit', 'shotDown', 'swivel', 'denied', 'clang', 'coins', 'upgrade', 'uiClick', 'uiOpen', 'uiClose'
])

/** Open (a muffle of 0 has no filter at all) and fully muffled cutoffs (Hz). */
const OPEN_HZ = 16000
const MUFFLED_HZ = 850
/** The low-pass cutoff for a muffle of 0..1, on an exponential (pitch) scale. */
export const muffleHz = (muffle: number): number =>
  OPEN_HZ * Math.pow(MUFFLED_HZ / OPEN_HZ, Math.max(0, Math.min(1, muffle)))

export const RECIPES: Record<SfxName, (pan: number, g: number) => void> = {
  // ── The volley ──
  fuse: (p, g) => {
    burst({ dur: 0.34, vol: 0.09 * g, type: 'highpass', f0: 5200, f1: 7600, pan: p })
    burst({ dur: 0.05, vol: 0.12 * g, type: 'bandpass', f0: 3000, q: 2, pan: p })
  },
  // A crack, the powder's roar, and the weight of the barrel under both.
  cannon: (p, g) => {
    burst({ dur: 0.05, vol: 0.5 * g, type: 'highpass', f0: 1800, pan: p })
    burst({ dur: 0.5, vol: 0.5 * g, f0: 2600, f1: 90, pan: p })
    tone({ wave: 'sine', f0: 170, f1: 38, dur: 0.42, vol: 0.62 * g, pan: p })
    tone({ wave: 'tri', f0: 92, f1: 30, dur: 0.3, vol: 0.34 * g, pan: p })
    burst({ dur: 0.9, vol: 0.07 * g, f0: 700, f1: 120, at: 0.16, pan: p })
  },
  thud: (p, g) => {
    tone({ wave: 'sine', f0: 130, f1: 46, dur: 0.16, vol: 0.34 * g, pan: p })
    burst({ dur: 0.09, vol: 0.18 * g, f0: 900, f1: 160, pan: p })
  },
  // Iron into brick: a hard knock, the burst, and bits that patter after it.
  wallHit: (p, g) => {
    tone({ wave: 'p50', f0: 230, f1: 52, dur: 0.1, vol: 0.2 * g, pan: p })
    burst({ dur: 0.36, vol: 0.52 * g, f0: 3400, f1: 170, pan: p })
    tone({ wave: 'sine', f0: 120, f1: 34, dur: 0.34, vol: 0.5 * g, pan: p })
    for (let i = 0; i < 4; i++) burst({ dur: 0.04, vol: 0.1 * g, type: 'bandpass', f0: 1500 + i * 420, q: 5, at: 0.13 + i * 0.055, pan: p })
  },
  // One brick on another: a dry clack.
  brickFall: (p, g) => {
    burst({ dur: 0.045, vol: 0.2 * g, type: 'bandpass', f0: 1900, f1: 900, q: 3.5, pan: p })
    tone({ wave: 'tri', f0: 420, f1: 210, dur: 0.05, vol: 0.12 * g, pan: p })
  },
  crumble: (p, g) => {
    burst({ dur: 0.75, vol: 0.26 * g, f0: 1500, f1: 190, pan: p })
    for (let i = 0; i < 6; i++) burst({ dur: 0.05, vol: (0.15 - i * 0.015) * g, type: 'bandpass', f0: 1300 + ((i * 7) % 5) * 330, q: 4, at: 0.05 + i * 0.085, pan: p })
  },
  // A beam that gives: stick and slip, falling.
  creak: (p, g) => {
    tone({ wave: 'saw', f0: 190, f1: 118, dur: 0.42, vol: 0.055 * g, vib: 34, vibRate: 27, attack: 0.05, pan: p })
    burst({ dur: 0.06, vol: 0.24 * g, type: 'bandpass', f0: 1100, q: 6, at: 0.4, pan: p })
  },
  rumble: (p, g) => {
    burst({ dur: 1.3, vol: 0.34 * g, f0: 260, f1: 60, pan: p })
    tone({ wave: 'sine', f0: 52, f1: 32, dur: 1.2, vol: 0.32 * g, vib: 6, vibRate: 11, attack: 0.08, pan: p })
  },
  // The castle comes down: it goes on for as long as the picture does.
  bigFall: (p, g) => {
    tone({ wave: 'sine', f0: 88, f1: 26, dur: 1.5, vol: 0.62 * g, pan: p })
    burst({ dur: 2.3, vol: 0.46 * g, f0: 1900, f1: 70, pan: p })
    burst({ dur: 1.4, vol: 0.28 * g, f0: 420, f1: 60, at: 0.35, pan: p })
    for (let i = 0; i < 9; i++) burst({ dur: 0.07, vol: 0.13 * g, type: 'bandpass', f0: 900 + ((i * 5) % 7) * 260, q: 3, at: 0.3 + i * 0.16, pan: p })
  },

  // ── The people on the walls ──
  // A war horn: a fifth, breath in it.
  horn: (p, g) => {
    for (const [f, at] of [[196, 0], [294, 0.24]] as const) {
      tone({ wave: 'saw', f0: f, f1: f * 1.01, dur: 0.52, vol: 0.075 * g, attack: 0.06, at, pan: p })
      tone({ wave: 'tri', f0: f / 2, dur: 0.5, vol: 0.14 * g, attack: 0.05, at, pan: p })
    }
  },
  // Off he goes: a small comic yelp that drops with him.
  wail: (p, g) => {
    tone({ wave: 'p25', f0: 880, f1: 300, dur: 0.46, vol: 0.075 * g, vib: 34, vibRate: 12, attack: 0.02, pan: p })
    tone({ wave: 'sine', f0: 900, f1: 310, dur: 0.46, vol: 0.09 * g, vib: 34, vibRate: 12, attack: 0.02, pan: p })
  },
  // A mage gathers fire.
  charge: (p, g) => {
    tone({ wave: 'sine', f0: 180, f1: 560, dur: 1.1, vol: 0.12 * g, vib: 14, vibRate: 9, attack: 0.3, pan: p })
    burst({ dur: 1.1, vol: 0.06 * g, type: 'bandpass', f0: 500, f1: 2400, q: 1.6, pan: p })
  },
  cannonFar: (p, g) => {
    burst({ dur: 0.42, vol: 0.32 * g, f0: 900, f1: 80, pan: p })
    tone({ wave: 'sine', f0: 120, f1: 36, dur: 0.4, vol: 0.4 * g, pan: p })
  },
  fireball: (p, g) => {
    burst({ dur: 0.55, vol: 0.28 * g, type: 'bandpass', f0: 500, f1: 1700, q: 0.9, pan: p })
    tone({ wave: 'tri', f0: 240, f1: 90, dur: 0.4, vol: 0.18 * g, pan: p })
  },

  // ── The enemy's turn ──
  // Hit in the air: a bright ping on top of a small burst.
  shotDown: (p, g) => {
    burst({ dur: 0.26, vol: 0.36 * g, f0: 3600, f1: 300, pan: p })
    arp([84, 91], 0.06, 'tri', 0.24 * g, 0.2, 0, p)
  },
  fortHit: (p, g) => {
    tone({ wave: 'sine', f0: 105, f1: 30, dur: 0.5, vol: 0.62 * g, pan: p })
    burst({ dur: 0.6, vol: 0.44 * g, f0: 1700, f1: 90, pan: p })
    tone({ wave: 'p50', f0: 150, f1: 60, dur: 0.12, vol: 0.14 * g, pan: p })
  },
  swivel: (p, g) => {
    burst({ dur: 0.03, vol: 0.34 * g, type: 'highpass', f0: 2400, pan: p })
    burst({ dur: 0.2, vol: 0.3 * g, f0: 3400, f1: 260, pan: p })
    tone({ wave: 'sine', f0: 260, f1: 80, dur: 0.16, vol: 0.3 * g, pan: p })
  },
  fireHit: (p, g) => {
    burst({ dur: 0.8, vol: 0.4 * g, f0: 2200, f1: 130, pan: p })
    burst({ dur: 1.2, vol: 0.1 * g, type: 'bandpass', f0: 1500, f1: 600, q: 0.7, at: 0.15, pan: p })
    tone({ wave: 'sine', f0: 96, f1: 34, dur: 0.5, vol: 0.4 * g, pan: p })
  },
  iceCast: (p, g) => {
    burst({ dur: 0.7, vol: 0.1 * g, type: 'highpass', f0: 3000, f1: 8000, pan: p })
    arp([88, 95, 100], 0.05, 'sine', 0.1 * g, 0.4, 0, p)
  },
  iceHit: (p, g) => {
    burst({ dur: 0.3, vol: 0.36 * g, type: 'highpass', f0: 2600, f1: 5200, pan: p })
    arp([103, 98, 107, 95, 101], 0.045, 'tri', 0.12 * g, 0.22, 0.02, p)
    tone({ wave: 'sine', f0: 150, f1: 48, dur: 0.3, vol: 0.4 * g, pan: p })
  },
  iceCrack: (p, g) => {
    burst({ dur: 0.09, vol: 0.34 * g, type: 'bandpass', f0: 3600, q: 2, pan: p })
    arp([100, 107, 103], 0.035, 'tri', 0.1 * g, 0.16, 0.01, p)
  },
  ouch: (p, g) => {
    tone({ wave: 'p25', f0: 420, f1: 250, dur: 0.17, vol: 0.08 * g, vib: 18, vibRate: 16, attack: 0.012, pan: p })
    tone({ wave: 'sine', f0: 430, f1: 250, dur: 0.17, vol: 0.09 * g, attack: 0.012, pan: p })
  },
  // Iron struck with all of the arm: a crack, and a bell that is not in tune
  clang: (p, g) => {
    burst({ dur: 0.05, vol: 0.42 * g, type: 'highpass', f0: 2600, pan: p })
    burst({ dur: 0.16, vol: 0.34 * g, f0: 2400, f1: 180, pan: p })
    tone({ wave: 'sine', f0: 170, f1: 52, dur: 0.24, vol: 0.5 * g, pan: p })
    for (const [f, v, d] of [[523, 0.16, 0.7], [1249, 0.13, 0.55], [2093, 0.1, 0.42], [3301, 0.06, 0.3]] as const) tone({ wave: 'sine', f0: f, f1: f * 0.985, dur: d, vol: v * g, attack: 0.002, pan: p })
  },
  denied: (_p, g) => tone({ wave: 'p50', f0: 140, f1: 110, dur: 0.14, vol: 0.18 * g }),

  // ── The dragon ──
  // A squeak that would like to be a roar.
  dragonPeep: (p, g) => {
    tone({ wave: 'saw', f0: 520, f1: 1150, dur: 0.16, vol: 0.05 * g, vib: 60, vibRate: 38, attack: 0.02, pan: p })
    tone({ wave: 'tri', f0: 1150, f1: 430, dur: 0.24, vol: 0.12 * g, vib: 50, vibRate: 31, at: 0.15, pan: p })
    burst({ dur: 0.18, vol: 0.05 * g, type: 'bandpass', f0: 2200, f1: 1200, q: 1.4, at: 0.14, pan: p })
  },
  dragonRoar: (p, g) => {
    tone({ wave: 'saw', f0: 74, f1: 122, dur: 0.4, vol: 0.13 * g, vib: 13, vibRate: 27, attack: 0.12, pan: p })
    tone({ wave: 'saw', f0: 122, f1: 48, dur: 1.2, vol: 0.16 * g, vib: 17, vibRate: 24, at: 0.36, pan: p })
    tone({ wave: 'sine', f0: 66, f1: 34, dur: 1.4, vol: 0.4 * g, at: 0.2, attack: 0.1, pan: p })
    burst({ dur: 1.4, vol: 0.24 * g, type: 'bandpass', f0: 1000, f1: 260, q: 0.8, at: 0.14, pan: p })
  },
  // Pressure, then fuel that burns: it holds as long as his breath.
  dragonFire: (p, g) => {
    burst({ dur: 0.3, vol: 0.3 * g, type: 'bandpass', f0: 500, f1: 2600, q: 0.8, pan: p })
    burst({ dur: 2.5, vol: 0.42 * g, f0: 2300, f1: 260, at: 0.12, pan: p })
    burst({ dur: 2.2, vol: 0.2 * g, f0: 300, f1: 70, at: 0.1, pan: p })
    tone({ wave: 'sine', f0: 72, f1: 38, dur: 2, vol: 0.3 * g, vib: 9, vibRate: 17, attack: 0.1, at: 0.1, pan: p })
  },
  wingBeat: (p, g) => {
    burst({ dur: 0.34, vol: 0.3 * g, f0: 420, f1: 110, pan: p })
    tone({ wave: 'sine', f0: 92, f1: 44, dur: 0.24, vol: 0.26 * g, attack: 0.04, pan: p })
  },
  eggCrack: (p, g) => {
    burst({ dur: 0.04, vol: 0.4 * g, type: 'bandpass', f0: 2600, q: 2.2, pan: p })
    burst({ dur: 0.05, vol: 0.26 * g, type: 'bandpass', f0: 3700, q: 3, at: 0.05, pan: p })
    burst({ dur: 0.09, vol: 0.22 * g, type: 'bandpass', f0: 1700, f1: 900, q: 2, at: 0.1, pan: p })
    tone({ wave: 'tri', f0: 300, f1: 140, dur: 0.1, vol: 0.16 * g, pan: p })
  },

  // ── Our own people ──
  // A few throats, and a drum under them.
  hurray: (p, g) => {
    for (const [n, f] of [196, 233, 262, 311, 392].entries()) {
      tone({ wave: 'saw', f0: f * 0.8, f1: f * 1.12, dur: 0.9 + n * 0.08, vol: 0.05 * g, vib: 9, vibRate: 6 + n, attack: 0.08, at: n * 0.03, pan: p })
      tone({ wave: 'tri', f0: f * 1.1, f1: f * 0.85, dur: 0.6, vol: 0.05 * g, vib: 8, vibRate: 5 + n, attack: 0.1, at: 0.85 + n * 0.04, pan: p })
    }
    burst({ dur: 1.4, vol: 0.14 * g, type: 'bandpass', f0: 1100, f1: 1600, q: 0.7, pan: p })
    tone({ wave: 'sine', f0: 96, f1: 50, dur: 0.3, vol: 0.34 * g, pan: p })
  },

  // ── Coins and menus ──
  coins: (_p, g) => {
    for (let i = 0; i < 6; i++) tone({ wave: 'tri', f0: midiHz(88 + [0, 4, 2, 7, 4, 9][i]!), dur: 0.11, vol: 0.13 * g, at: i * 0.085 })
  },
  // The smith's hammer, and the piece rings.
  upgrade: (_p, g) => {
    burst({ dur: 0.05, vol: 0.24 * g, type: 'bandpass', f0: 2600, q: 3 })
    arp([76, 83, 88], 0.055, 'tri', 0.2 * g, 0.24, 0.02)
  },
  uiClick: (_p, g) => {
    tone({ wave: 'tri', f0: 620, f1: 380, dur: 0.05, vol: 0.2 * g })
    burst({ dur: 0.018, vol: 0.1 * g, type: 'bandpass', f0: 2400, q: 2 })
  },
  uiOpen: (_p, g) => arp([67, 74], 0.05, 'tri', 0.17 * g, 0.09),
  uiClose: (_p, g) => arp([72, 65], 0.045, 'tri', 0.13 * g, 0.08)
}

// ─── Drop-in SFX files ───────────────────────────────────────────────────────
// A file in public/audio/sfx/ named after a recipe replaces it (see
// `game/assets/overrides.ts`). Decoded on an OfflineAudioContext, which needs
// no user gesture, so the buffers are ready before the first shot and the
// autoplay policy never sees a context it would refuse.

/** The files carry their own balance (`loud` in the sound lab's designs); this sets them all over the music. */
const FILE_GAIN = 1.25
const fileBuffers = new Map<string, AudioBuffer>()
let filesRequested = false

/** The sounds a first minute needs, in the order it needs them; the rest follow. */
const SFX_FIRST: readonly string[] = ['cannon', 'wallHit', 'brickFall', 'crumble', 'thud']
/** Fetched only where there is a dragon. */
const DRAGON_SFX: readonly string[] = ['dragonPeep', 'dragonRoar', 'dragonFire', 'wingBeat', 'eggCrack']
/** Fetched only where somebody cheers. */
const CHEER_SFX: readonly string[] = ['hurray']
/** Files in flight at once: the first-load download is for the code, not these. */
const SFX_PARALLEL = 3

/**
 * Fetch and decode the drop-in SFX files, a few at a time, first-minute
 * sounds first. Called once the first scene is up, NOT at boot, where they
 * would queue in front of the code on a slow link. Until a file lands
 * its sound plays from the synth recipe, so nothing waits on it.
 */
export const loadSfxOverrides = (): void => {
  if (filesRequested || SFX_FILES.size === 0) return
  filesRequested = true
  const Offline = window.OfflineAudioContext
    ?? (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext
  if (!Offline) return
  const decoder = new Offline(2, 1, 44100)
  const queue = [...SFX_FILES].filter(([name]) => (dragon.on || !DRAGON_SFX.includes(name)) && (cheers.on || !CHEER_SFX.includes(name))).sort(([a], [b]) => {
    const ia = SFX_FIRST.indexOf(a)
    const ib = SFX_FIRST.indexOf(b)
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib)
  })
  const next = (): Promise<void> => {
    const item = queue.shift()
    if (!item) return Promise.resolve()
    const [name, url] = item
    return fetch(url)
      .then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(buf => decoder.decodeAudioData(buf))
      .then(ab => { fileBuffers.set(name, ab) })
      .catch(e => console.warn(`[sfx] drop-in "${name}" could not be loaded — keeping the synth`, e))
      .then(next)
  }
  for (let k = 0; k < SFX_PARALLEL; k++) void next()
}

const playFile = (buf: AudioBuffer, pan: number, gain: number): void => {
  const a = audio()
  if (!a) return
  const dest = out(pan)
  if (!dest) return
  const src = a.ctx.createBufferSource()
  src.buffer = buf
  src.playbackRate.value = pitch
  const g = a.ctx.createGain()
  g.gain.value = FILE_GAIN * gain
  src.connect(g).connect(dest)
  src.start()
  registerOneShotSource(src)
}

const play = (name: SfxName, pan: number, gain: number, muffle = 0): void => {
  if (!canPlay()) return
  const a = audio()
  if (!a || a.ctx.state !== 'running') return
  const gap = GAP[name] ?? 0.02
  const now = a.ctx.currentTime
  const last = lastAt.get(name) ?? -1
  if (now - last < gap) return
  while (recent.length && now - recent[0]! > CAP_WINDOW) recent.shift()
  if (recent.length >= CAP && !NEVER_DROP.has(name)) return
  recent.push(now)
  lastAt.set(name, now)
  const vary = VARY.has(name)
  const g = Math.max(0.05, Math.min(1.4, gain * (TRIM[name] ?? 1) * (vary ? 0.9 + Math.random() * 0.2 : 1)))
  pitch = vary ? 0.96 + Math.random() * 0.08 : 1
  const duckFor = DUCK_FOR[name]
  if (duckFor) duckMusic(duckFor)
  // Muffled: one low-pass in front of the SAME sfx bus, so the mute, the
  // volume and the ad gates hold for it like for any other sound.
  if (muffle > 0.01) {
    try {
      route = a.ctx.createBiquadFilter()
      route.type = 'lowpass'
      route.frequency.value = muffleHz(muffle)
      route.Q.value = 0.7
      route.connect(a.sfx)
      // Every voice of a recipe ends within ~2 s; then the filter goes too.
      const r = route
      setTimeout(() => { try { r.disconnect() } catch { /* gone */ } }, 2500)
    } catch { route = null }
  }
  try {
    const file = fileBuffers.get(name)
    if (file) playFile(file, pan, g)
    else RECIPES[name]?.(pan, g)
  } catch { /* a voice failed to start — never fatal */ } finally {
    route = null
    pitch = 1
  }
}

export const installSynth = (): void => {
  setSfxPlayer(play)
}
