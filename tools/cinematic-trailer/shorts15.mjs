#!/usr/bin/env node
// ─── The 15-second Shorts pack ─────────────────────────────────────────────
//
//   node tools/cinematic-trailer/shorts15.mjs              every variant
//   node tools/cinematic-trailer/shorts15.mjs A C          only these
//   node tools/cinematic-trailer/shorts15.mjs --draft      from the 360x640 draft takes
//
// Eight ≤ 15 s cuts for TikTok, YouTube Shorts and Reels (`cut-shorts15.mjs`),
// each cut from the long takes `make.mjs --cut cut-takes15.mjs --work shorts15
// --record-only` filmed once (real gameplay on the virtual clock; the story
// films with their interface). On top: a hook caption from frame 0 and the
// beats' captions on the game's own tech plate, a white flash, a boom and a
// small punch-in on every hit cut, and the end card: the big logo on the
// loaders' night-blue grid with the "PLAY FREE ON CRAZYGAMES" plate.
//
// The sound is mixed here like `make.mjs`: the v2 score spliced on the bar
// grid (a body, then its own closing bars under the card), each take's game
// sound effects from its window, the lines the story films spoke (their
// logged voice events, the game's own files), the trailer's narrator/Flux
// lines, the score ducked under speech, mastered to −14 LUFS.
//
// Output: preview-videos/shorts15/<n>-<slug>.mp4 (1080x1920 30 fps H.264
// High, AAC 256k) and a frame strip per cut (<n>-<slug>.strip.png).

import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { BAR_S, VARIANTS, CTA } from './cut-shorts15.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const require = createRequire(join(ROOT, 'package.json'))
const FFMPEG = require('ffmpeg-static')
const SR = 48000
const FPS = 30
const argv = process.argv.slice(2)
const DRAFT = argv.includes('--draft')
const PICK = argv.filter((a) => !a.startsWith('--'))
const [W, H] = DRAFT ? [360, 640] : [1080, 1920]
const TAKES = join(ROOT, 'preview-videos', DRAFT ? 'shorts15-draft' : 'shorts15', 'shots')
const OUT = join(ROOT, 'preview-videos', 'shorts15' + (DRAFT ? '-draft' : ''))
const WORK = join(OUT, '.work')
const SCORE = join(ROOT, 'tools/cinematic-trailer/music-v2/trailer140.wav')
const VOICE_DIR = join(ROOT, 'public/audio/voice/en')
const say = (...a) => console.log('[shorts15]', ...a)
mkdirSync(WORK, { recursive: true })

const run = (cmd, args) => new Promise((ok, fail) => {
  const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], cwd: ROOT })
  let err = ''
  p.stderr.on('data', (d) => { err += d })
  p.on('exit', (c) => (c === 0 ? ok() : fail(new Error(`${cmd} exited ${c}\n${err.slice(-3000)}`))))
})
const ff = (args) => run(FFMPEG, ['-y', '-loglevel', 'error', ...args])
const decode = (file) => {
  const r = spawnSync(FFMPEG, ['-loglevel', 'error', '-i', file, '-f', 'f32le', '-ac', '2', '-ar', String(SR), 'pipe:1'], { maxBuffer: 1 << 30 })
  if (r.status !== 0) throw new Error(`decode ${file}: ${r.stderr}`)
  return new Float32Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.length / 4)
}
const lufs = (buf) => {
  const tmp = join(WORK, 'lufs.f32')
  writeFileSync(tmp, Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength))
  const r = spawnSync(FFMPEG, ['-nostats', '-f', 'f32le', '-ar', String(SR), '-ac', '2', '-i', tmp, '-af', 'ebur128=framelog=quiet', '-f', 'null', '-'], { encoding: 'utf8' })
  rmSync(tmp)
  const m = /I:\s+(-?[\d.]+) LUFS/.exec(r.stderr.split('Summary:').pop() ?? '')
  return m ? Number(m[1]) : -70
}
const dbGain = (db) => Math.pow(10, db / 20)
const frameAt = (sec) => Math.round(sec * FPS)

// ─── The plates: the game's tech plate (cut corners, neon edge, deep navy,
// Russo One in cream with a dark ink outline), drawn by headless Chrome at
// the frame's own pixels as a transparent full-frame PNG. ───────────────────
const FONT = 'data:font/woff2;base64,' + readFileSync(join(ROOT, 'node_modules/@fontsource/russo-one/files/russo-one-latin-400-normal.woff2')).toString('base64')
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const ink = (u, k) => [[2.5, 3], [-2, -2], [2, -2], [-2, 2], [0, 2.5], [0, -2], [2.5, 0], [-2, 0]].map(([x, y]) => `${x * u * k}px ${y * u * k}px 0 #070d1c`).join(',')
const plateHtml = (p) => {
  const u = W / 720
  const k = (p.size ?? 1)
  const edge = p.edge ?? '#ffcd00'
  const lines = p.lines.map((l, i) => {
    const big = i === 0 ? 58 : 48
    const color = l.startsWith('*') ? '#a8f5ff' : i === 0 ? '#ffe98f' : '#ffffff'
    return `<div class="l" style="font-size:${big * u * k}px;color:${color};text-shadow:${ink(u, k * (i === 0 ? 1.25 : 1))}">${esc(l.replace(/^\*/, ''))}</div>`
  }).join('')
  return `<!doctype html><html><head><style>
@font-face { font-family: 'Russo One'; src: url('${FONT}') format('woff2') }
html, body { margin: 0; width: ${W}px; height: ${H}px; background: transparent; overflow: hidden }
.wrap { position: absolute; left: 0; right: 0; top: ${Math.round(H * (p.y ?? 0.2))}px; transform: translateY(-50%) rotate(${p.tilt ?? 0}deg); display: flex; justify-content: center;
  filter: drop-shadow(0 ${6 * u}px ${10 * u}px rgba(0,0,0,.6)) }
.plate { --e: ${edge}; --c: ${20 * u * k}px; --bw: ${4 * u}px; max-width: ${Math.round(W * (p.width ?? 0.9))}px; box-sizing: border-box; padding: ${12 * u * k}px ${22 * u * k}px ${14 * u * k}px;
  clip-path: polygon(var(--c) 0, 100% 0, 100% calc(100% - var(--c)), calc(100% - var(--c)) 100%, 0 100%, 0 var(--c));
  border: var(--bw) solid var(--e);
  background:
    linear-gradient(135deg, transparent calc(50% - 1px), var(--e) calc(50% - 1px), var(--e) calc(50% + var(--bw)), transparent calc(50% + var(--bw))) left top / var(--c) var(--c) no-repeat border-box,
    linear-gradient(135deg, transparent calc(50% - var(--bw)), var(--e) calc(50% - var(--bw)), var(--e) calc(50% + 1px), transparent calc(50% + 1px)) right bottom / var(--c) var(--c) no-repeat border-box,
    linear-gradient(var(--e), var(--e)) right ${7 * u}px top ${7 * u}px / ${16 * u}px ${3 * u}px no-repeat padding-box,
    linear-gradient(var(--e), var(--e)) right ${7 * u}px top ${7 * u}px / ${3 * u}px ${16 * u}px no-repeat padding-box,
    linear-gradient(var(--e), var(--e)) left ${7 * u}px bottom ${7 * u}px / ${16 * u}px ${3 * u}px no-repeat padding-box,
    linear-gradient(var(--e), var(--e)) left ${7 * u}px bottom ${7 * u}px / ${3 * u}px ${16 * u}px no-repeat padding-box,
    repeating-linear-gradient(115deg, rgba(255,255,255,.035) 0 ${2 * u}px, rgba(255,255,255,0) ${2 * u}px ${8 * u}px) padding-box,
    linear-gradient(180deg, #243a63 0%, #142243 62%, #0a1224 100%) padding-box;
  box-shadow: inset 0 0 ${22 * u}px color-mix(in srgb, var(--e) 30%, transparent), inset 0 ${3 * u}px 0 rgba(255,255,255,.12);
  text-align: center; font-family: 'Russo One', 'Segoe UI Emoji', sans-serif }
.l { line-height: 1.14; letter-spacing: ${0.5 * u}px; white-space: nowrap }
.l + .l { margin-top: ${4 * u * k}px }
</style></head><body><div class="wrap"><div class="plate">${lines}</div></div></body></html>`
}

let browser = null
const renderPlate = async (p, file) => {
  if (!browser) {
    const { chromium } = require('playwright-core')
    browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio'] })
  }
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })
  try {
    await page.setContent(plateHtml(p))
    await page.evaluate(() => document.fonts.ready)
    // Every line on one line: a line too wide for the plate shrinks until it fits.
    await page.evaluate(() => {
      for (const el of document.querySelectorAll('.l')) {
        let f = parseFloat(el.style.fontSize)
        while (el.scrollWidth > el.clientWidth + 1 && f > 8) { f *= 0.96; el.style.fontSize = f + 'px' }
      }
    })
    await page.screenshot({ path: file, omitBackground: true })
  } finally { await page.close() }
}

// ─── One cut ────────────────────────────────────────────────────────────────
const takeFile = (id) => join(TAKES, id, `trailer-shot-trailer-portrait-${W}x${H}.mp4`)
const takeLen = new Map()
const takeSeconds = (id) => {
  if (!takeLen.has(id)) {
    const r = spawnSync(FFMPEG, ['-i', takeFile(id)], { encoding: 'utf8' })
    const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(r.stderr)
    takeLen.set(id, m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : 0)
  }
  return takeLen.get(id)
}

const cutOne = async (v, n) => {
  const slug = `${n}-${v.slug}`
  const work = join(WORK, slug)
  mkdirSync(work, { recursive: true })
  // The timeline: every shot on the bar grid, frame-exact.
  let at = 0
  const shots = v.shots.map((s) => {
    const start = at
    at += s.bars * BAR_S
    const frames = frameAt(at) - frameAt(start)
    const from = frameAt(s.at ?? 0)
    if (!existsSync(takeFile(s.id))) throw new Error(`${slug}: take ${s.id} not recorded (${takeFile(s.id)})`)
    const len = takeSeconds(s.id)
    if ((from + frames) / FPS > len + 0.02) throw new Error(`${slug}: ${s.id} needs ${((from + frames) / FPS).toFixed(2)} s of a ${len.toFixed(2)} s take`)
    return { ...s, start, startFrame: frameAt(start), frames, from }
  })
  const cardStart = at
  const cardFrames = frameAt(at + v.endCard.bars * BAR_S) - frameAt(at)
  const totalFrames = frameAt(at) + cardFrames
  const TOTAL = totalFrames / FPS
  if (TOTAL > 15.0) throw new Error(`${slug}: ${TOTAL.toFixed(2)} s is over 15 s`)
  say(`${slug}: ${shots.length} shots + card = ${TOTAL.toFixed(2)} s`)

  // ── Sound ──
  const N = Math.ceil(TOTAL * SR)
  const sfxBus = new Float32Array(N * 2)
  const voBus = new Float32Array(N * 2)
  const musicBus = new Float32Array(N * 2)
  const EDGE = Math.round(0.008 * SR)
  const place = (bus, src, t0, len, gain = 1) => {
    const o = Math.round(t0 * SR)
    const n2 = Math.min(len ?? src.length / 2, src.length / 2, N - o)
    for (let i = 0; i < n2; i++) {
      const e = Math.min(1, i / EDGE, (n2 - 1 - i) / EDGE)
      bus[2 * (o + i)] += src[2 * i] * gain * e
      bus[2 * (o + i) + 1] += src[2 * i + 1] * gain * e
    }
  }
  const voSpans = []
  const speak = (file, t, gain = 1) => {
    const line = decode(file)
    place(voBus, line, t, undefined, dbGain(v.levels.voice - lufs(line)) * gain)
    voSpans.push([t, t + line.length / 2 / SR])
  }
  for (const s of shots) {
    const dir = join(TAKES, s.id)
    // A draft take filmed for its contact sheet only has no sound yet: silence.
    const fxFile = join(dir, 'sfx.wav')
    if (!existsSync(fxFile) && !DRAFT) throw new Error(`${slug}: take ${s.id} has no sfx.wav`)
    const fx = existsSync(fxFile) ? decode(fxFile) : new Float32Array(2)
    place(sfxBus, fx.subarray(Math.round(s.from / FPS * SR) * 2), s.startFrame / FPS, Math.round(s.frames / FPS * SR), s.sfxGain ?? 1)
    // The take's own spoken lines (the story films), inside the window.
    if (s.voice) {
      const log = JSON.parse(readFileSync(join(dir, 'audio-log.json'), 'utf8')).events.filter((e) => e.k === 'v')
      const seen = new Map()
      for (const e of log) {
        if (Array.isArray(s.voice) && !s.voice.includes(e.n)) continue
        if (seen.has(e.n) && e.t - seen.get(e.n) < 3) continue
        seen.set(e.n, e.t)
        const t = e.t - s.from / FPS
        if (t < -0.05 || t > s.frames / FPS - 0.4) continue
        const name = decodeURIComponent(new URL(e.u, 'http://x').pathname.split('/').pop())
        const file = join(VOICE_DIR, name)
        if (!existsSync(file)) { say(`! ${slug}: no voice file ${name}`); continue }
        speak(file, s.startFrame / FPS + Math.max(0, t), s.voiceGain ?? 1)
      }
    }
    for (const o of s.vo ?? []) speak(o.file ? join(ROOT, o.file) : join(VOICE_DIR, `${o.line}.ogg`), s.startFrame / FPS + (o.beat ?? 0) * BAR_S / 4, o.gain ?? 1)
  }
  for (const o of v.endCard.vo ?? []) speak(join(ROOT, o.file), cardStart + (o.beat ?? 0) * BAR_S / 4, o.gain ?? 1)
  // A boom on every flash cut and on the card: the game's own heavy stomp
  // (rendered once through its synth by make.mjs, lifted from its cut-hits).
  const stomp = decode(join(ROOT, 'preview-videos/trailer-shorts/cut-hits.wav')).subarray(Math.round(2.5667 * SR) * 2, Math.round(3.9 * SR) * 2)
  for (const s of shots) if (s.flash) place(sfxBus, stomp, s.startFrame / FPS, undefined, 0.9)
  place(sfxBus, stomp, frameAt(cardStart) / FPS, undefined, 1)
  // The score: a body from `v.score[0]`, then its closing bars under the card.
  const music = decode(SCORE)
  let barAt = 0
  for (const part of v.score) {
    const from = Math.round(part.fromBar * BAR_S * SR)
    const len = Math.round(part.bars * BAR_S * SR)
    place(musicBus, music.subarray(from * 2, (from + len) * 2), barAt * BAR_S, len)
    barAt += part.bars
  }
  const duck = dbGain(-v.levels.duckDb)
  const fadeFrom = TOTAL - 0.9
  for (let i = 0; i < N; i++) {
    const t = i / SR
    let g = 1
    for (const [a, b] of voSpans) {
      if (t < a - 0.05 || t > b + 0.4) continue
      const kk = t < a ? (a - t) / 0.05 : t > b ? (t - b) / 0.4 : 0
      g = Math.min(g, duck + (1 - duck) * kk)
    }
    if (t > fadeFrom) g *= Math.max(0, 1 - (t - fadeFrom) / (TOTAL - fadeFrom))
    musicBus[2 * i] *= g
    musicBus[2 * i + 1] *= g
    const gx = 1 - (1 - g) * 0.6
    sfxBus[2 * i] *= gx
    sfxBus[2 * i + 1] *= gx
  }
  const gm = dbGain(v.levels.music - lufs(musicBus))
  const gs = dbGain(v.levels.sfx - lufs(sfxBus))
  const mix = new Float32Array(N * 2)
  for (let i = 0; i < mix.length; i++) mix[i] = musicBus[i] * gm + sfxBus[i] * gs + voBus[i]
  const gMaster = dbGain(v.levels.master - lufs(mix))
  for (let i = 0; i < mix.length; i++) mix[i] *= gMaster
  const mixFile = join(work, 'mix.f32')
  writeFileSync(mixFile, Buffer.from(mix.buffer))

  // ── Plates ──
  const caps = [...(v.captions ?? []), { ...CTA, from: cardStart + 0.25, to: TOTAL + 1, pop: true }]
  for (const [i, c] of caps.entries()) await renderPlate(c, join(work, `cap${i}.png`))

  // ── Picture ──
  const inputs = []
  const chains = []
  shots.forEach((s, k) => {
    inputs.push('-i', takeFile(s.id))
    const punch = s.flash ? (s.punch ?? 0.06) : (s.punch ?? 0)
    const zoom = punch ? `,scale=w='2*trunc(iw*(1+${punch}*max(0\\,1-n/${(0.3 * FPS).toFixed(1)}))/2)':h=-2:eval=frame:flags=lanczos,crop=${W}:${H}` : ''
    const flash = s.flash ? `,fade=t=in:st=0:d=${s.flash}:color=white` : ''
    const out = s.whiteOut ? `,fade=t=out:st=${(s.frames / FPS - s.whiteOut).toFixed(3)}:d=${s.whiteOut}:color=white` : ''
    // Trimmed by time: a draft take is 15 fps, a final one 30.
    chains.push(`[${k}:v]trim=start=${(s.from / FPS).toFixed(4)}:end=${((s.from + s.frames) / FPS + 0.001).toFixed(4)},setpts=PTS-STARTPTS,fps=${FPS},trim=end_frame=${s.frames}${zoom},format=yuv444p${flash}${out},setsar=1[v${k}]`)
  })
  const cardS = (cardFrames / FPS).toFixed(4)
  const ci = shots.length
  const logoPx = Math.round(W * 0.92)
  inputs.push('-f', 'lavfi', '-i', `color=c=0x0b1426:s=${W}x${H}:r=${FPS}:d=${cardS}`)
  inputs.push('-loop', '1', '-framerate', String(FPS), '-t', cardS, '-i', join(ROOT, 'public/images/logo/mega-droid-logo-2400.png'))
  const grid = Math.round(96 * W / 1080)
  chains.push(`[${ci}:v]drawgrid=w=${grid}:h=${grid}:t=${DRAFT ? 1 : 2}:c=0x22355c@0.55,format=yuv444p[bg]`)
  // The logo lands: 12 % big to its size in 0.25 s (by frame count: the scale
  // filter's `t` does not count from this stream's start), then holds (lanczos, down from its 2400 px master: never upscaled).
  chains.push(`[${ci + 1}:v]scale=w='2*trunc(${logoPx}*(1+0.12*max(0\\,1-n/${(0.25 * FPS).toFixed(1)}))/2)':h=-2:eval=frame:flags=lanczos,format=rgba[logo]`)
  chains.push(`[bg][logo]overlay=x=(W-w)/2:y=${Math.round(H * 0.36)}-h/2:shortest=1:eval=frame:format=yuv444,fade=t=in:st=0:d=0.15:color=white,format=yuv444p,setsar=1[card]`)
  const vlist = shots.map((_, k) => `[v${k}]`).join('') + '[card]'
  chains.push(`${vlist}concat=n=${shots.length + 1}:v=1:a=0[base]`)
  let last = 'base'
  caps.forEach((c, i) => {
    const idx = ci + 2 + i
    inputs.push('-loop', '1', '-framerate', String(FPS), '-t', TOTAL.toFixed(3), '-i', join(work, `cap${i}.png`))
    // Each plate pops in (0.12 s) and out (0.1 s) at its own times.
    chains.push(`[${idx}:v]format=rgba,fade=t=in:st=${c.from.toFixed(3)}:d=0.12:alpha=1,fade=t=out:st=${Math.max(c.from, c.to - 0.1).toFixed(3)}:d=0.1:alpha=1[c${i}]`)
    chains.push(`[${last}][c${i}]overlay=0:0:format=yuv444:enable='between(t,${c.from.toFixed(3)},${c.to.toFixed(3)})'[o${i}]`)
    last = `o${i}`
  })
  // Blended in 4:4:4 above (overlay's default 4:2:0 blend smears the logo's and the plates' edges); 4:2:0 only for the encode.
  chains.push(`[${last}]format=yuv420p[v]`)
  const file = join(OUT, `${slug}.mp4`)
  await ff([
    ...inputs,
    '-f', 'f32le', '-ar', String(SR), '-ac', '2', '-i', mixFile,
    '-filter_complex', chains.join(';'),
    '-map', '[v]', '-map', `${ci + 2 + caps.length}:a`,
    '-c:v', 'libx264', '-preset', DRAFT ? 'veryfast' : 'slow', '-crf', DRAFT ? '23' : '16', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
    // A fresh keyframe once the logo has landed: coded from frames of its
    // zoom-in, the still logo stayed soft (blur probe 0.15 against 0.18 as a still).
    '-force_key_frames', `${(frameAt(cardStart) / FPS + 0.3).toFixed(3)}`, '-x264-params', 'keyint=60',
    '-r', String(FPS), '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11',
    '-c:a', 'aac', '-b:a', '256k', '-ar', String(SR),
    '-frames:v', String(totalFrames), '-shortest', '-movflags', '+faststart',
    file
  ])
  rmSync(mixFile)
  // A strip to review: one frame every 0.75 s.
  await ff(['-i', file, '-vf', `fps=4/3,scale=180:-1,tile=10x2`, '-frames:v', '1', join(OUT, `${slug}.strip.png`)])
  say(`✓ ${file}`)
}

try {
  const list = VARIANTS.map((v, i) => [v, String(i + 1).padStart(2, '0')]).filter(([v]) => !PICK.length || PICK.includes(v.key))
  for (const [v, n] of list) await cutOne(v, n)
} finally {
  await browser?.close()
}
