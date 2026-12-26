#!/usr/bin/env node
// ─── pnpm cinematic-trailer ────────────────────────────────────────────────
//
// Mega Droid's cinematic trailer (roadmap #X1), generated, never filmed by
// hand: every shot is real gameplay recorded on the virtual clock
// (tools/preview-video, scenario `trailer-shot`), every sound effect is the
// game's own synth replaying what the game asked for while filming, the music
// is the game's boss theme rendered offline, and Atlas speaks his own shipped
// English lines. The cut sits on the music's bars (`cut.mjs`).
//
//   pnpm cinematic-trailer                    record every shot, then assemble
//   pnpm cinematic-trailer --shots a,b        re-record only these, reuse the rest
//   pnpm cinematic-trailer --assemble         reuse every recorded shot
//   pnpm cinematic-trailer --draft            15 fps, 960x540: fast review cut
//   pnpm cinematic-trailer --draft --shots a --sheet   record only, a contact sheet per shot
//   pnpm cinematic-trailer --short            the 30 s portrait cut for YouTube Shorts
//                                             (cut-short.mjs, 720x1280; the options above apply)
//   pnpm cinematic-trailer --shorts           the 2026-12 Shorts cut: 1080x1920 (dpr 3 over a
//                                             360x640 phone), cut-shorts.mjs, ≤ 30 s
//   pnpm cinematic-trailer --v3               the 2026-12 trailer (cut-v3.mjs)
//   … --url http://localhost:2091 --shots a,b --record-only    one of several runs side by side
//   … --cut <file.mjs>                        any other cut sheet (exploring: long takes + --sheet)
//
// A shot may start `skip` beats into its take (a fight opens on its hits, not
// its wind-up): the take is recorded that much longer and trimmed.
//
// Output: preview-videos/mega-droid-cinematic-trailer.mp4 (H.264 High 4:2:0,
// CRF 14, AAC 320k, −14 LUFS). Shot masters (lossless) and stems sit in
// preview-videos/trailer/ (or trailer-draft/). Both are gitignored.

import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { renderShotSfx } from './sfx-render.mjs'
import { startServer, assertOwnServer, originFor } from '../preview-video/lib/server.mjs'
import { launchBrowser } from '../preview-video/lib/browser.mjs'
import config from '../preview-video/preview.config.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const require = createRequire(join(ROOT, 'package.json'))
const FFMPEG = require('ffmpeg-static')
const SR = 48000

// ── Options ──
const argv = process.argv.slice(2)
const has = (f) => argv.includes(f)
const val = (f) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : null }
// --v2: the human-style cut (cut-v2.mjs): a narrator and Flux speak, the pilot plays like a player.
// --v3: the 2026-12 cut (cut-v3.mjs): the sculpted bosses and the best moments of the game, same score and voices.
const V3 = has('--v3')
const V2 = has('--v2') || V3
// --short: the 30 s portrait cut (cut-short.mjs), on the v2 score and voices.
const SHORTS = has('--shorts')
const SHORT = has('--short') || SHORTS
const CUT_FILE = val('--cut')
const { CUT, BAR_S, VOICE_DIR } = await import(CUT_FILE ? `./${CUT_FILE}` : SHORTS ? './cut-shorts.mjs' : SHORT ? './cut-short.mjs' : V3 ? './cut-v3.mjs' : V2 ? './cut-v2.mjs' : './cut.mjs')
const DRAFT = has('--draft')
const ASSEMBLE = has('--assemble')
const SHEET = has('--sheet')
// --record-only: record the takes and render their sound, no cut (takes for another assembler).
const RECORD_ONLY = has('--record-only')
// --work <name>: the takes' folder under preview-videos/ (default by cut kind).
const WORK_NAME = val('--work')
const ONLY = val('--shots')?.split(/[,+]/).filter(Boolean) ?? null
const FPS = DRAFT ? 15 : 30
const ORIENT = SHORT ? 'portrait' : 'landscape'
// A draft is half the CSS pixels at dpr 1: the portrait one keeps the final's layout.
const [W, H] = SHORTS ? (DRAFT ? [360, 640] : [1080, 1920]) : SHORT ? (DRAFT ? [360, 640] : [720, 1280]) : (DRAFT ? [960, 540] : [1920, 1080])
// The Shorts cut films the same 360x640 phone layout at dpr 3 (native 1080x1920).
const DPR = DRAFT ? 1 : SHORTS ? 3 : 2
const NAME = SHORTS ? 'trailer-shorts' : SHORT ? 'trailer-short' : V3 ? 'trailer-v3' : V2 ? 'trailer-v2' : 'trailer'
const TAG = SHORTS ? '-shorts-1080x1920' : SHORT ? '-short-720x1280' : V3 ? '-v3' : V2 ? '-v2' : ''
const WORK = join(ROOT, 'preview-videos', (WORK_NAME ?? NAME) + (DRAFT ? '-draft' : ''))
const FINAL = DRAFT
  ? join(WORK, `mega-droid-cinematic-trailer${TAG}-draft.mp4`)
  : join(ROOT, 'preview-videos', `mega-droid-cinematic-trailer${TAG}.mp4`)
const clipName = `trailer-shot-trailer-${ORIENT}-${W}x${H}.mp4`

const say = (...a) => console.log('[trailer]', ...a)
const die = (m) => { console.error(`[trailer] ✗ ${m}`); process.exit(1) }
for (const s of CUT.shots) if (ONLY && !ONLY.every((id) => CUT.shots.some((c) => c.id === id))) die(`unknown shot in --shots ${ONLY}`)

// ── The timeline: every shot starts on a frame boundary of the bar grid ──
const frameAt = (sec) => Math.round(sec * FPS)
let at = 0
const timeline = CUT.shots.map((s) => {
  const start = at
  at += s.bars * BAR_S
  return { ...s, start, frames: frameAt(at) - frameAt(start), startFrame: frameAt(start), skipFrames: s.skip ? frameAt(s.skip * BAR_S / 4) : 0 }
})
const cardStart = at
const cardFrames = frameAt(at + CUT.endCard.bars * BAR_S) - frameAt(at)
const totalFrames = frameAt(at) + cardFrames
const TOTAL_S = totalFrames / FPS
say(`${timeline.length} shots + end card = ${TOTAL_S.toFixed(2)} s, ${totalFrames} frames @ ${FPS} fps`)

const run = (cmd, args, opts = {}) => new Promise((ok, fail) => {
  const p = spawn(cmd, args, { stdio: opts.quiet ? ['ignore', 'pipe', 'pipe'] : 'inherit', env: { ...process.env, ...(opts.env ?? {}) }, cwd: ROOT })
  let err = ''
  p.stderr?.on('data', (d) => { err += d })
  p.on('exit', (c) => (c === 0 ? ok() : fail(new Error(`${cmd} exited ${c}\n${err.slice(-2000)}`))))
})
const ff = (args) => run(FFMPEG, ['-y', '-loglevel', 'error', ...args], { quiet: true })

/** Decode any audio file into interleaved stereo float32 at SR. */
const decode = (file) => {
  const r = spawnSync(FFMPEG, ['-loglevel', 'error', '-i', file, '-f', 'f32le', '-ac', '2', '-ar', String(SR), 'pipe:1'], { maxBuffer: 1 << 30 })
  if (r.status !== 0) throw new Error(`decode ${file}: ${r.stderr}`)
  return new Float32Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.length / 4)
}

/** Integrated loudness (LUFS) of interleaved stereo float32. */
const lufs = (buf) => {
  const tmp = join(WORK, 'lufs.f32')
  writeFileSync(tmp, Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength))
  const r = spawnSync(FFMPEG, ['-nostats', '-f', 'f32le', '-ar', String(SR), '-ac', '2', '-i', tmp, '-af', 'ebur128=framelog=quiet', '-f', 'null', '-'], { encoding: 'utf8' })
  rmSync(tmp)
  const m = /I:\s+(-?[\d.]+) LUFS/.exec(r.stderr.split('Summary:').pop() ?? '')
  return m ? Number(m[1]) : -70
}
const dbGain = (db) => Math.pow(10, db / 20)

// ── 1. Record ──
mkdirSync(WORK, { recursive: true })
// --url <server>: a dev server already up (several runs recording side by side share it).
const server = val('--url') ? { url: val('--url'), stop: async () => {} } : await startServer({
  repoRoot: ROOT, port: config.server.port, mode: 'dev', command: config.server.command,
  args: config.server.args, env: config.server.env, readyTimeoutMs: config.server.readyTimeoutMs,
  log: { info: (m) => say(m), ok: (m) => say(m), warn: (m) => say('!', m), step: (m) => say(m) }
})
const shutdown = async () => { try { await server.stop() } catch { /* gone */ } }
process.on('SIGINT', async () => { await shutdown(); process.exit(130) })

try {
  await assertOwnServer({ url: server.url, expectTitle: config.title, log: { ok: (m) => say(m), info: () => {}, warn: (m) => say('!', m) } })
  for (const s of timeline) {
    const dir = join(WORK, 'shots', s.id)
    const clip = join(dir, clipName)
    const want = !ASSEMBLE && (!ONLY || ONLY.includes(s.id))
    if (!want && (existsSync(clip) || SHEET || (RECORD_ONLY && ONLY))) continue
    if (!want) throw new Error(`shot ${s.id} was never recorded — run without --assemble/--shots`)
    say(`── recording ${s.id} (${(s.frames / FPS).toFixed(2)} s)`)
    rmSync(dir, { recursive: true, force: true })
    mkdirSync(dir, { recursive: true })
    await run(process.execPath, [
      join(ROOT, 'tools/preview-video/record.mjs'),
      '--formats', 'trailer', '--scenarios', 'trailer-shot',
      // One extra frame of handle: the cut takes exactly `frames`.
      '--duration', String((s.skipFrames + s.frames + 1) / FPS),
      '--fps', String(FPS), '--orientations', ORIENT, `--${ORIENT}`, `${W}x${H}`, '--dpr', String(DPR),
      '--quality', DRAFT ? 'balanced' : 'lossless', '--no-poster',
      // Our server, by URL: the recorder never starts (or second-guesses) its own.
      '--url', server.url, '--no-serve',
      // A story film is filmed with its interface (its captions and overlays are DOM).
      ...(s.clean === false ? ['--no-clean'] : []),
      '--out', dir
    ], { env: { TRAILER_SHOT: s.id, TRAILER_AUDIO_LOG: join(dir, 'audio-log.json') } })
    if (!existsSync(clip)) throw new Error(`shot ${s.id}: the recorder wrote no clip`)
    if (SHEET) {
      const every = Math.max(1, Math.floor((s.skipFrames + s.frames) / 12))
      await ff(['-i', clip, '-vf', `select='not(mod(n\,${every}))',scale=${SHORT ? 270 : 480}:-1,tile=${SHORT ? '6x2' : '4x3'}`, '-frames:v', '1', join(dir, 'sheet.png')])
      say(`sheet → ${join(dir, 'sheet.png')}`)
    }
  }
  if (SHEET) { await shutdown(); process.exit(0) }
  // One of several runs side by side: the assembling run renders the sound.
  if (RECORD_ONLY && ONLY) { await shutdown(); say(`✓ ${ONLY.join(', ')}`); process.exit(0) }

  // ── 2. Sound effects, per shot, through the game's synth ──
  const { browser, close } = await launchBrowser({ log: { info: () => {}, ok: () => {}, warn: (m) => say('!', m) } })
  try {
    // One render per take, as long as its longest use (a take may be cut twice).
    const takeS = new Map()
    for (const s of timeline) takeS.set(s.id, Math.max(takeS.get(s.id) ?? 0, (s.skipFrames + s.frames) / FPS + 0.05))
    for (const [id, sec] of takeS) {
      const dir = join(WORK, 'shots', id)
      const r = await renderShotSfx(browser, server.url ?? originFor(config.server.port), join(dir, 'audio-log.json'), sec, join(dir, 'sfx.wav'))
      say(`sfx ${id}: ${r.sounds} sounds`)
    }
    // A boom on every flash cut: the game's own heavy stomp, through the same synth.
    const hits = timeline.filter((s) => s.flash).map((s) => ({ t: s.startFrame / FPS, k: 's', n: 'stomp', p: 0, g: 1.3, m: 0 }))
    hits.push({ t: cardStart, k: 's', n: 'stomp', p: 0, g: 1.3, m: 0 })
    writeFileSync(join(WORK, 'cut-hits.json'), JSON.stringify({ fps: FPS, events: hits }))
    await renderShotSfx(browser, server.url, join(WORK, 'cut-hits.json'), TOTAL_S, join(WORK, 'cut-hits.wav'))
  } finally { await close() }
} finally {
  await shutdown()
}
// The browser and the server are closed by now.
if (RECORD_ONLY) { say('✓ takes recorded (--record-only)'); process.exit(0) }

// ── 3. Music: the boss theme ("Overload", 140 BPM), from bar 0 ──
const musicDir = join(WORK, 'music')
const V2_SCORE = join(ROOT, 'tools/cinematic-trailer/music-v2/trailer140.wav')
const SCORED = (V2 || SHORT) && existsSync(V2_SCORE)
if (SCORED) { /* the v2 score: ElevenLabs Music, stretched to the bar grid */ }
else if (!existsSync(join(musicDir, 'boss.wav'))) {
  await run(process.execPath, [join(ROOT, 'tools/music-render.mjs'), '--out', musicDir, '--wav', '--seconds', String(Math.ceil(TOTAL_S + 4)), 'boss'])
}

// ── 4. The mix ──
const N = Math.ceil(TOTAL_S * SR)
const sfxBus = new Float32Array(N * 2)
const voBus = new Float32Array(N * 2)
const musicBus = new Float32Array(N * 2)
const EDGE = Math.round(0.008 * SR) // a click-free cut: 8 ms ramps at every shot edge
const place = (bus, src, at0, len, gain = 1) => {
  const o = Math.round(at0 * SR)
  const n = Math.min(len ?? src.length / 2, src.length / 2, N - o)
  for (let i = 0; i < n; i++) {
    const e = Math.min(1, i / EDGE, (n - 1 - i) / EDGE)
    bus[2 * (o + i)] += src[2 * i] * gain * e
    bus[2 * (o + i) + 1] += src[2 * i + 1] * gain * e
  }
}
for (const s of timeline) {
  const fx = decode(join(WORK, 'shots', s.id, 'sfx.wav'))
  place(sfxBus, fx.subarray(Math.round(s.skipFrames / FPS * SR) * 2), s.startFrame / FPS, Math.round(s.frames / FPS * SR))
}
place(sfxBus, decode(join(WORK, 'cut-hits.wav')), 0, N)
// Atlas / the narrator and Flux (and one laugh from Vex): each line levelled on its own, then placed.
const voSpans = []
for (const s of [...timeline, { startFrame: frameAt(cardStart), vo: CUT.endCard.vo }]) {
  for (const v of s.vo ?? []) {
    const line = decode(v.file ? join(ROOT, v.file) : join(ROOT, VOICE_DIR, `${v.line}.ogg`))
    const t = s.startFrame / FPS + (v.beat ?? 0) * (BAR_S / 4)
    place(voBus, line, t, undefined, dbGain(CUT.levels.voice - lufs(line)) * (v.gain ?? 1))
    voSpans.push([t, t + line.length / 2 / SR])
  }
}
// The score: render starts its first step 50 ms in; bar 0 lands on frame 0.
const music = SCORED ? decode(V2_SCORE) : decode(join(musicDir, 'boss.wav')).subarray(Math.round(0.05 * SR) * 2)
// A cut sheet may splice the score (`score`: runs of its bars, end to end;
// `place` ramps each edge, so a splice on a downbeat does not click).
let barAt = 0
for (const part of CUT.score ?? []) {
  const from = Math.round(part.fromBar * BAR_S * SR)
  const len = Math.round(part.bars * BAR_S * SR)
  place(musicBus, music.subarray(from * 2, (from + len) * 2), barAt * BAR_S, len)
  barAt += part.bars
}
if (!CUT.score) place(musicBus, music, 0, N)
// Duck the score under every line (the game's own −7 dB, 50 ms down, 400 ms back),
// and fade it out over the end card's last bars.
const duck = dbGain(-CUT.levels.duckDb)
const fadeFrom = cardStart + (CUT.endCard.bars - CUT.endCard.fadeBars) * BAR_S
for (let i = 0; i < N; i++) {
  const t = i / SR
  let g = 1
  for (const [a, b] of voSpans) {
    if (t < a - 0.05 || t > b + 0.4) continue
    const k = t < a ? (a - t) / 0.05 : t > b ? (t - b) / 0.4 : 0
    g = Math.min(g, duck + (1 - duck) * k)
  }
  if (t > fadeFrom) g *= Math.max(0, 1 - (t - fadeFrom) / (TOTAL_S - fadeFrom))
  musicBus[2 * i] *= g
  musicBus[2 * i + 1] *= g
  // The effects give way too: a line of speech is never fought by an impact.
  const gx = 1 - (1 - g) * 0.75
  sfxBus[2 * i] *= gx
  sfxBus[2 * i + 1] *= gx
}
const gm = dbGain(CUT.levels.music - lufs(musicBus))
const gs = dbGain(CUT.levels.sfx - lufs(sfxBus))
const mix = new Float32Array(N * 2)
for (let i = 0; i < mix.length; i++) mix[i] = musicBus[i] * gm + sfxBus[i] * gs + voBus[i]
const gMaster = dbGain(CUT.levels.master - lufs(mix))
for (let i = 0; i < mix.length; i++) mix[i] *= gMaster
const mixFile = join(WORK, 'mix.f32')
writeFileSync(mixFile, Buffer.from(mix.buffer))
say(`mix: music ×${gm.toFixed(2)}, sfx ×${gs.toFixed(2)}, master ×${gMaster.toFixed(2)}, ${voSpans.length} voice lines`)

// ── 5. Picture: the shots on the bar grid, white flashes on the hits, the end card ──
const inputs = []
const chains = []
timeline.forEach((s, k) => {
  inputs.push('-i', join(WORK, 'shots', s.id, clipName))
  const flash = s.flash ? `,fade=t=in:st=0:d=${s.flash}:color=white` : ''
  const out = s.whiteOut ? `,fade=t=out:st=${(s.frames / FPS - s.whiteOut).toFixed(3)}:d=${s.whiteOut}:color=white` : ''
  chains.push(`[${k}:v]trim=start_frame=${s.skipFrames}:end_frame=${s.skipFrames + s.frames},setpts=PTS-STARTPTS,fps=${FPS},format=yuv444p${flash}${out}[v${k}]`)
})
// End card: the boot loader's night blue and grid, the logo fading in.
const cardS = (cardFrames / FPS).toFixed(4)
// The lockup is 5:4 (public/images/logo/, store-art/brand/logo.mjs).
const logoPx = Math.min(Math.round(560 * H / 1080), Math.round(W * 0.84))
inputs.push('-f', 'lavfi', '-i', `color=c=0x0b1426:s=${W}x${H}:r=${FPS}:d=${cardS}`)
inputs.push('-loop', '1', '-framerate', String(FPS), '-t', cardS, '-i', join(ROOT, 'public/images/logo/mega-droid-logo-1024.webp'))
const ci = timeline.length
const grid = Math.round(96 * Math.min(W, H) / 1080)
chains.push(`[${ci}:v]drawgrid=w=${grid}:h=${grid}:t=${DRAFT ? 1 : 2}:c=0x22355c@0.55,format=yuv444p[bg]`)
chains.push(`[${ci + 1}:v]scale=${logoPx}:-2,format=rgba,fade=t=in:st=0:d=0.5:alpha=1[logo]`)
chains.push(`[bg][logo]overlay=(W-w)/2:(H-h)/2:shortest=1,fade=t=in:st=0:d=0.12:color=white,fade=t=out:st=${(cardFrames / FPS - 0.6).toFixed(3)}:d=0.6,format=yuv444p[card]`)
const vlist = timeline.map((_, k) => `[v${k}]`).join('') + '[card]'
chains.push(`${vlist}concat=n=${timeline.length + 1}:v=1:a=0,format=yuv420p[v]`)
mkdirSync(dirname(FINAL), { recursive: true })
await ff([
  ...inputs,
  '-f', 'f32le', '-ar', String(SR), '-ac', '2', '-i', mixFile,
  '-filter_complex', chains.join(';'),
  '-map', '[v]', '-map', `${ci + 2}:a`,
  '-c:v', 'libx264', '-preset', 'slow', '-crf', DRAFT ? '22' : '14', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
  // The mix is already at −14 LUFS; loudnorm's TRUE-peak limiter (it
  // oversamples) holds the AAC encode under −1 dBTP, which a sample limiter
  // (alimiter) did not: the encode overshot it to −0.6.
  '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11',
  '-c:a', 'aac', '-b:a', '320k', '-ar', String(SR),
  '-frames:v', String(totalFrames), '-shortest', '-movflags', '+faststart',
  FINAL
])
rmSync(mixFile)
say(`✓ ${FINAL}`)
