#!/usr/bin/env node
// ─── pnpm audio:record ───────────────────────────────────────────────────────
//
// Records the composed songs (`src/game/audio/songs.ts`) and the synthesized
// sounds (`src/game/audio/synth.ts`) into .ogg files: medium, weak and very weak
// devices play those instead of synthesizing every note again
// (`src/game/audio/recordings.ts`; owner, 2026-12-30).
//
//   public/audio/rec/<song>.ogg   one pass of a song, at the synth's own level
//                                 (times LEVEL), then
//                                   · a song of the rotation: its echo dying away
//                                     (the next pass or song starts under it);
//                                   · `boss` and `intro`, which loop in the file:
//                                     the first HEAD seconds of the repeat, so the
//                                     loop's seam has the same echo on both sides.
//   public/audio/rec/sounds.ogg   every sound without a file of its own in
//                                 public/audio/sfx, and the two jingles, one after
//                                 the other (mono)
//   src/game/audio/recordings.json  where each begins and ends; the content hashes
//
// Deterministic: a seeded Math.random, an OfflineAudioContext. Run it again after
// changing a song or a recipe (`tests/game/recordings.test.ts` says so).
//
//   node tools/audio-record.mjs [--check] [song …|sounds]
//   --check: decode what is there and compare it with a fresh render, write nothing

import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { sourceHash } from './audio-source-hash.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(join(ROOT, 'package.json'))
const { chromium } = require('playwright-core')
const ffmpeg = require('ffmpeg-static')
const OUT = join(ROOT, 'public/audio/rec')
const MANIFEST = join(ROOT, 'src/game/audio/recordings.json')

/** What the files hold of the synth's own level: the boss peaks over full scale. */
const LEVEL = 0.8
/** Enough for phones and tablets, and a third less memory than 48 kHz. */
const RATE = 32000
/** The echo after a rotating song's last note; the repeat's start in a looping one. */
const TAIL = 2.6
const HEAD = 4
const LOOPS = ['boss', 'intro']
const SONGS = ['hub', 'scrapyard', 'blaze', 'cryo', 'volt', 'gale', 'magnet', 'drill', 'tide', 'neon', 'rotor', 'fortress', 'drift', 'circuit', 'boss', 'intro']

const argv = process.argv.slice(2)
const CHECK = argv.includes('--check')
const asked = argv.filter(a => !a.startsWith('--'))
const wanted = asked.length ? asked : [...SONGS, 'sounds']
const manifest = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : { songs: {}, sounds: {} }
const hasFile = new Set(readdirSync(join(ROOT, 'public/audio/sfx')).map(f => f.slice(0, f.lastIndexOf('.'))))

// 1. The songs and the recipes, bundled with vite's own build. The recipes ask
//    `./engine` for the graph: here they get an offline one.
const { build } = await import('vite')
const STUB = {
  engine: `
    let g = null, nz = null; const waves = new Map()
    export const setGraph = (ctx) => { g = { ctx, sfx: ctx.destination, music: ctx.destination, voice: ctx.destination }; nz = null; waves.clear() }
    export const audio = () => g
    export const canPlay = () => true
    export const duckMusic = () => {}
    export const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12)
    export const noise = () => {
      if (nz) return nz
      const n = g.ctx.sampleRate; nz = g.ctx.createBuffer(1, n, n); const d = nz.getChannelData(0)
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1
      return nz
    }
    export const pulse = (duty) => {
      if (waves.has(duty)) return waves.get(duty)
      const N = 48, real = new Float32Array(N), imag = new Float32Array(N)
      for (let n = 1; n < N; n++) { real[n] = Math.sin(2 * Math.PI * n * duty) / (n * Math.PI); imag[n] = (1 - Math.cos(2 * Math.PI * n * duty)) / (n * Math.PI) }
      const w = g.ctx.createPeriodicWave(real, imag); waves.set(duty, w); return w
    }`,
  useAssets: 'export const registerOneShotSource = () => {}',
  overrides: 'export const SFX_FILES = new Map(), MUSIC_FILES = new Map()',
  recordings: 'export const recordedSound = () => null, loadRecordedSounds = () => {}',
  entry: `
    export { RECIPES } from '${join(ROOT, 'src/game/audio/synth.ts').replace(/\\/g, '/')}'
    export { setGraph } from './engine'
    export * from '${join(ROOT, 'src/game/audio/songs.ts').replace(/\\/g, '/')}'`
}
const stubs = {
  name: 'stubs',
  enforce: 'pre',
  resolveId: (id) => {
    if (id.endsWith('rec-entry')) return '\0rec:entry'
    const name = id.split('/').pop()
    return name in STUB && name !== 'entry' ? `\0rec:${name}` : null
  },
  load: (id) => (id.startsWith('\0rec:') ? STUB[id.slice(5)] : null)
}
const res = await build({
  configFile: false, logLevel: 'silent', plugins: [stubs], resolve: { alias: { '@': join(ROOT, 'src') } },
  build: { write: false, minify: false, lib: { entry: 'rec-entry', formats: ['iife'], name: 'Rec' } }
})
const bundle = (Array.isArray(res) ? res[0] : res).output[0].code

// 2. A headless Chrome of its own.
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--mute-audio'] })
const page = await browser.newPage()
page.on('pageerror', e => console.error('page:', e.message))
await page.evaluate(bundle + ';window.Rec = Rec')
await page.evaluate(({ LEVEL, RATE }) => {
  const seed = (s) => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
  const b64 = (chans, k) => {
    const n = chans[0].length, pcm = new Float32Array(n * chans.length)
    chans.forEach((d, c) => { for (let i = 0; i < n; i++) pcm[i * chans.length + c] = d[i] * k })
    const u = new Uint8Array(pcm.buffer); let bin = ''
    for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000))
    return btoa(bin)
  }
  /** `voiced`: notes are played up to there; the rest of `len` is what rings on. */
  window.song = async (id, extra, repeat) => {
    Math.random = seed(7)
    const song = Rec.getSong(id), spb = 60 / song.bpm / 4, pass = Rec.songSeconds(song)
    const len = pass + extra, voiced = repeat ? len : pass
    const ctx = new OfflineAudioContext(2, Math.round(len * RATE), RATE)
    const out = Rec.makeOut(ctx, ctx.destination, song)
    // The sequencer's way: a little ahead of the clock, so the graph only ever
    // holds the voices that sound.
    let step = 0, t = 0
    const until = (at) => {
      while (t < Math.min(at, voiced - 1e-6)) {
        if (step >= song.steps.length) step = song.loopBar * 16
        Rec.playStep(out, song, step, t, spb); t += spb; step++
      }
    }
    const CHUNK = 4096 / RATE
    until(CHUNK + 0.3)
    for (let at = CHUNK; at < len; at += CHUNK) { const to = at + CHUNK + 0.3; void ctx.suspend(at).then(() => { until(to); void ctx.resume() }) }
    const buf = await ctx.startRendering()
    const L = buf.getChannelData(0), R = buf.getChannelData(1)
    let peak = 0
    for (let i = 0; i < L.length; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]))
    return { pcm: b64([L, R], LEVEL), peak, pass, bar: spb * 16, loopBar: song.loopBar }
  }
  /** One sound, or a jingle (kind given): mono, without the silence after it. */
  window.sound = async (name, jingle) => {
    Math.random = seed(11)
    const ctx = new OfflineAudioContext(1, RATE * 4, RATE)
    Rec.setGraph(ctx)
    if (jingle) Rec.playJingleNotes(ctx, ctx.destination, jingle)
    else Rec.RECIPES[name](0, 1)
    const d = (await ctx.startRendering()).getChannelData(0)
    let end = d.length, peak = 0
    while (end > 1 && Math.abs(d[end - 1]) < 0.0012) end--
    for (let i = 0; i < end; i++) peak = Math.max(peak, Math.abs(d[i]))
    return { pcm: b64([d.slice(0, end)], LEVEL), peak, seconds: end / RATE }
  }
  window.names = () => Object.keys(Rec.RECIPES)
  /** A file as the game will hear it: its samples, first channel. */
  window.decode = async (data) => {
    const u = Uint8Array.from(atob(data), c => c.charCodeAt(0))
    const buf = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(u.buffer)
    return { pcm: b64([buf.getChannelData(0)], 1), length: buf.length, channels: buf.numberOfChannels }
  }
}, { LEVEL, RATE })

const floats = (b64) => { const b = Buffer.from(b64, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)) }
const encode = (pcm, channels, quality, file) => new Promise((ok, fail) => {
  const p = spawn(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'f32le', '-ar', String(RATE), '-ac', String(channels), '-i', '-', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-c:a', 'libvorbis', '-q:a', String(quality), file], { stdio: ['pipe', 'inherit', 'inherit'] })
  p.on('exit', c => (c === 0 ? ok() : fail(new Error(`ffmpeg exited ${c}`))))
  p.stdin.end(pcm)
})
/** How far the file is from the render: the shift that fits best (samples), the
 *  level (dB) and what is left between them (dB under the sound). */
const compare = async (file, want) => {
  const d = await page.evaluate(b => window.decode(b), readFileSync(file).toString('base64'))
  const got = floats(d.pcm)
  const err = (shift) => { let e = 0, s = 0; for (let i = RATE; i < Math.min(want.length, got.length, RATE * 9) - 64; i++) { const x = want[i], y = got[i + shift] ?? 0; e += (x - y) ** 2; s += x * x } return e / s }
  let best = 0
  for (let k = -40; k <= 40; k++) if (err(k) < err(best)) best = k
  let a = 0, b = 0
  for (let i = 0; i < want.length; i++) { a += want[i] ** 2; b += (got[i] ?? 0) ** 2 }
  return { shift: best, level: +(10 * Math.log10(b / a)).toFixed(2), rest: +(10 * Math.log10(err(best))).toFixed(1), longer: got.length - want.length }
}
const hash = (file) => createHash('sha1').update(readFileSync(file)).digest('hex').slice(0, 8)
mkdirSync(OUT, { recursive: true })
let bad = 0
const report = (name, file, peak, c, seconds) => {
  const kb = Math.round(readFileSync(file).length / 1024)
  const ok = Math.abs(c.shift) <= 1 && Math.abs(c.level) < 0.5 && Math.abs(c.longer) < 1200
  if (!ok) bad++
  console.log(`${ok ? 'ok ' : 'BAD'} ${name.padEnd(10)} ${seconds.toFixed(1).padStart(6)} s ${String(kb).padStart(5)} KB  peak ${(peak * LEVEL).toFixed(2)}  shift ${c.shift}  level ${c.level} dB  coding noise ${c.rest} dB  length ${c.longer}`)
}

try {
  for (const id of SONGS.filter(s => wanted.includes(s))) {
    const loops = LOOPS.includes(id)
    const r = await page.evaluate(([i, x, l]) => window.song(i, x, l), [id, loops ? HEAD : TAIL, loops])
    const file = join(OUT, `${id}.ogg`)
    const pcm = Buffer.from(r.pcm, 'base64')
    if (!CHECK) await encode(pcm, 2, 3, file)
    const both = floats(r.pcm), left = new Float32Array(both.length / 2)
    for (let i = 0; i < left.length; i++) left[i] = both[2 * i]
    report(id, file, r.peak, await compare(file, left), left.length / RATE)
    const end = r.pass + HEAD
    manifest.songs[id] = { v: hash(file), pass: +r.pass.toFixed(5), bar: +r.bar.toFixed(5), ...(loops ? { loop: [+(end - (r.pass - r.loopBar * r.bar)).toFixed(5), +end.toFixed(5)] } : {}) }
  }
  if (wanted.includes('sounds')) {
    const names = (await page.evaluate(() => window.names())).filter(n => !hasFile.has(n))
    const parts = [], sounds = {}
    // A start a moment in, and room between them: the codec smears a sharp
    // attack backwards, and a sound pitched up must not run into the next.
    const GAP = new Float32Array(Math.round(RATE * 0.06))
    let at = 0, peak = 0
    const push = (d) => { parts.push(d); at += d.length }
    push(GAP)
    for (const n of [...names, 'victory', 'defeat']) {
      const s = await page.evaluate(([a, j]) => window.sound(a, j), [n, n === 'victory' || n === 'defeat' ? n : null])
      peak = Math.max(peak, s.peak)
      sounds[n] = [+(at / RATE).toFixed(5), +s.seconds.toFixed(5)]
      push(floats(s.pcm))
      push(GAP)
    }
    const all = new Float32Array(at)
    let o = 0
    for (const d of parts) { all.set(d, o); o += d.length }
    const file = join(OUT, 'sounds.ogg')
    if (!CHECK) await encode(Buffer.from(all.buffer), 1, 4, file)
    report('sounds', file, peak, await compare(file, all), at / RATE)
    console.log(`    ${names.length} sounds and 2 jingles`)
    manifest.sounds = sounds
    manifest.soundsV = hash(file)
  }
} finally { await browser.close() }
if (!CHECK) {
  manifest.level = LEVEL
  manifest.rate = RATE
  manifest.source = sourceHash(ROOT)
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1) + '\n')
}
if (bad) { console.error(`${bad} file(s) do not match what the synth plays`); process.exitCode = 1 }
