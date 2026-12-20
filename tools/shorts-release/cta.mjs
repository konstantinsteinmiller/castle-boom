#!/usr/bin/env node
/**
 * ─── The call-to-action cut of a Short ──────────────────────────────────────
 *
 *   node tools/shorts-release/cta.mjs [shorts.json]
 *
 * Lays the "PLAY FREE ON CRAZYGAMES / Search: Mega Droid" plate over the
 * Shorts trailer from `cta.from` seconds to the end and writes `video`
 * (720×1280 by default). The plate is the game's own tech plate (cut corners,
 * neon edge, deep navy fill, Russo One in cream with an ink outline), drawn
 * by headless Chrome at the output's exact pixel size, so it is as sharp as
 * the frame it sits on.
 *
 * Placement: the bottom of a 9:16 frame is covered by every platform's own
 * interface (the caption and the channel line, ~20 % on TikTok, Reels and
 * Shorts) and the right edge by the like / comment column. The plate sits
 * centred at `centerY` (0.755, below the end card logo) and 72 % wide, which keeps it inside all three
 * safe areas.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = resolve(dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '../..')
const require = createRequire(resolve(root, 'package.json'))
const ffmpeg = require('ffmpeg-static')

export const renderCta = async ({ configPath = resolve(root, 'tools/shorts-release/shorts.json'), log = console.log } = {}) => {
  const cfg = JSON.parse(readFileSync(configPath, 'utf8'))
  const { cta } = cfg
  const [W, H] = cta.size
  const src = resolve(root, cfg.source)
  const out = resolve(root, cfg.video)
  const work = resolve(root, 'preview-videos/.shorts-release')
  mkdirSync(work, { recursive: true })
  const png = resolve(work, `cta-${W}x${H}.png`)

  // inline: a page set from a string is about:blank and may not load file:// fonts
  const font = 'data:font/woff2;base64,' + readFileSync(resolve(root, 'node_modules/@fontsource/russo-one/files/russo-one-latin-400-normal.woff2')).toString('base64')
  const u = W / 720 // every size below is for a 720-wide frame
  const html = `<!doctype html><html><head><style>
@font-face { font-family: 'Russo One'; src: url('${font}') format('woff2') }
html, body { margin: 0; width: ${W}px; height: ${H}px; background: transparent; overflow: hidden }
.wrap { position: absolute; left: 0; right: 0; top: ${Math.round(H * cta.centerY)}px; transform: translateY(-50%); display: flex; justify-content: center;
  filter: drop-shadow(0 ${6 * u}px ${10 * u}px rgba(0,0,0,.55)) }
.plate { --e: ${cta.edge}; --c: ${18 * u}px; --bw: ${4 * u}px; width: ${Math.round(W * 0.72)}px; box-sizing: border-box; padding: ${12 * u}px ${14 * u}px ${13 * u}px;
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
  text-align: center; font-family: 'Russo One', sans-serif }
.t { font-size: ${27 * u}px; line-height: 1.15; white-space: nowrap; color: #ffe98f; letter-spacing: ${0.5 * u}px;
  text-shadow: ${2.5 * u}px ${3 * u}px 0 #070d1c, -${2 * u}px -${2 * u}px 0 #070d1c, ${2 * u}px -${2 * u}px 0 #070d1c, -${2 * u}px ${2 * u}px 0 #070d1c, 0 ${2.5 * u}px 0 #070d1c, 0 -${2 * u}px 0 #070d1c, ${2.5 * u}px 0 0 #070d1c, -${2 * u}px 0 0 #070d1c }
.s { margin-top: ${6 * u}px; font-size: ${23 * u}px; color: #ffffff;
  text-shadow: ${2 * u}px ${2.5 * u}px 0 #070d1c, -${1.6 * u}px -${1.6 * u}px 0 #070d1c, ${1.6 * u}px -${1.6 * u}px 0 #070d1c, -${1.6 * u}px ${1.6 * u}px 0 #070d1c }
.s b { color: #a8f5ff; font-weight: 400 }
</style></head><body><div class="wrap"><div class="plate">
<div class="t">▶ ${cta.title}</div>
<div class="s">${cta.subtitle.replace(/:\s*(.*)$/, ': <b>$1</b>')}</div>
</div></div></body></html>`

  const { chromium } = require('playwright-core')
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio'] })
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })
    await page.setContent(html)
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: png, omitBackground: true })
  } finally {
    await browser.close()
  }
  log(`cta: plate ${png}`)

  const fade = `fade=t=in:st=${cta.from}:d=${cta.fadeIn}:alpha=1`
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', src, '-loop', '1', '-i', png,
    '-filter_complex', `[0:v]scale=${W}:${H}:flags=lanczos,setsar=1[v];[1:v]format=rgba,${fade}[p];[v][p]overlay=0:0:shortest=1:enable='gte(t,${cta.from})',format=yuv420p[o]`,
    '-map', '[o]', '-map', '0:a', '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-profile:v', 'high', '-movflags', '+faststart',
    '-c:a', 'copy', out], { stdio: 'inherit' })
  log(`cta: ✓ ${out}`)
  return out
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  renderCta({ configPath: process.argv[2] ? resolve(process.argv[2]) : undefined }).catch(e => { console.error(e); process.exit(1) })
}
