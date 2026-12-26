#!/usr/bin/env node
// ─── Look for the best frame of a shot ─────────────────────────────────────
// Plays shots (scenarios/_best.mjs, else _shots.mjs) on the recorder's virtual
// clock, saves a full-size frame every `--every` ms and a contact sheet with
// each frame's time on it, so a screenshot is CHOSEN, never whatever a timer hit.
//
//   node tools/promotion/moments.mjs --shots b-blaze,slide --ms 4000 --every 200 --out <dir>
//     [--clean]                 no interface (trailer look)
//     [--size 1920x1080@2]      output size @ device pixel ratio
//     [--mobile]                a phone (touch controls)
//     [--url http://localhost:2091]  a server already up
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import config from '../preview-video/preview.config.mjs'
import { startServer, assertOwnServer } from '../preview-video/lib/server.mjs'
import { launchBrowser, openPage } from '../preview-video/lib/browser.mjs'
import { createLogger } from '../preview-video/lib/log.mjs'
import { createCtx } from '../preview-video/record.mjs'
import { captureScenario } from '../preview-video/lib/capture.mjs'
import { CLOCK_SOURCE, armPageClock, createNodeClock } from '../preview-video/lib/clock.mjs'
import { randomSeedSource } from '../preview-video/lib/determinism.mjs'
import { cleanFeedScripts } from '../preview-video/lib/clean.mjs'
import { play } from '../preview-video/scenarios/_drive.mjs'
import { SHOTS as OLD } from '../preview-video/scenarios/_shots.mjs'
import { SHOTS as BEST } from '../preview-video/scenarios/_best.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const sharp = createRequire(join(ROOT, 'package.json'))('sharp')
export const ALL = { ...OLD, ...BEST }

// The lesson overlays, speech, toasts and the pause/help buttons say nothing
// in a still; the bars, the boss's name, the weapons and the damage numbers do.
const HIDE = ['.skip-btn', '.coach', '.holo-glyph', '.lesson-pointer', '.input-cue', '.checklist', '.lessons', '.training-frame', '.lvl-pop', '.loot-card', '.bubble', '.scene-say', '.atlas-say', '.flux-say', '.door-prompt', '.title-card', '.toast', '.toasts', '.big-banner', '.obj', '.top-status', '.locator', '.level-track', '.compass', '.capture', '.sky-clock', '.clock']
export const HIDE_HINTS = `(() => { const css = "${HIDE.join(', ')} { display: none !important; }"; const sheet = new CSSStyleSheet(); sheet.replaceSync(css); const put = () => { try { if (!document.adoptedStyleSheets.includes(sheet)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet] } catch (e) {} }; put(); document.addEventListener("DOMContentLoaded", put); setInterval(put, 100) })()`

/** Play `shot` and hand over the frames at `times` (ms), each a PNG at full size. */
export async function framesOf({ browser, url, shot, times, size, clean = false, mobile = false, log }) {
  const { w, h, dpr } = size
  const variant = { cssWidth: Math.round(w / dpr), cssHeight: Math.round(h / dpr), width: w, height: h, dpr, isMobile: mobile, hasTouch: mobile, locale: 'en-US' }
  const fps = 30
  const durationMs = Math.max(...times) + 40
  const target = new URL('/', url)
  for (const [k, v] of Object.entries(config.urlParams ?? {})) target.searchParams.set(k, v)
  const { page, cdp, close } = await openPage(browser, {
    variant, url: target.href, muteSocketsTo: url, log,
    initScripts: [randomSeedSource(7), ...(clean ? cleanFeedScripts(config.clean) : [HIDE_HINTS]), CLOCK_SOURCE]
  })
  const clock = createNodeClock()
  const ctx = createCtx({ page, cdp, log, variant, fps, durationMs, clock, config, mode: 'virtual', clean })
  const want = new Map(times.map((t) => [Math.round((t / 1000) * fps), t]))
  const out = []
  try {
    await shot.stage(ctx)
    await armPageClock(page)
    const r = await captureScenario({
      page, cdp, variant, mode: 'virtual', fps, durationMs, ctx, clock, log: { ...log, info: () => {} },
      scenario: { record: async (c) => { await shot.play?.(c); await play(c, durationMs) } },
      skip: (i) => !want.has(i),
      onFrame: async (png, i) => { if (png && want.has(i)) out.push({ ms: want.get(i), png }) }
    })
    for (const e of r.errors) log.warn(e)
  } finally { await close() }
  return out
}

export const openStudio = async (log, url) => {
  const server = url ? { url, stop: async () => {} } : await startServer({ repoRoot: ROOT, port: config.server.port, mode: 'dev', command: config.server.command, args: config.server.args, env: config.server.env, readyTimeoutMs: config.server.readyTimeoutMs, log })
  await assertOwnServer({ url: server.url, expectTitle: config.title, log })
  const { browser, close } = await launchBrowser({ headed: false, log })
  return { browser, url: server.url, close: async () => { await close(); await server.stop() } }
}

/** Frames side by side, each with its time. */
export const contactSheet = async (frames, file, { cols = 4, width = 480 } = {}) => {
  const meta = await sharp(frames[0].png).metadata()
  const H = Math.round(width * meta.height / meta.width)
  const cells = await Promise.all(frames.map(async (f, i) => ({
    input: await sharp(f.png).resize(width, H).composite([{ input: Buffer.from(`<svg width="60" height="24"><rect width="60" height="24" fill="#000"/><text x="6" y="17" font-size="16" font-family="Arial" fill="#fff">${f.ms}</text></svg>`), left: 0, top: 0 }]).toBuffer(),
    left: (i % cols) * width, top: Math.floor(i / cols) * H
  })))
  await sharp({ create: { width: width * cols, height: H * Math.ceil(frames.length / cols), channels: 3, background: '#000' } }).composite(cells).jpeg({ quality: 82 }).toFile(file)
}

const main = async () => {
  const argv = process.argv.slice(2)
  const val = (f, d) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : d }
  const log = createLogger('moments')
  const out = resolve(val('--out', join(ROOT, 'preview-videos/moments')))
  const ms = Number(val('--ms', 4000))
  const every = Number(val('--every', 250))
  const from = Number(val('--from', 0))
  const m = /^(\d+)x(\d+)@([\d.]+)$/.exec(val('--size', '1920x1080@2'))
  const size = { w: +m[1], h: +m[2], dpr: +m[3] }
  const times = []
  for (let t = from; t < ms; t += every) times.push(t)
  const studio = await openStudio(log, val('--url'))
  let bad = 0
  try {
    for (const id of val('--shots', '').split(',').filter(Boolean)) {
      if (!ALL[id]) { log.error(`no shot ${id}`); bad++; continue }
      const t0 = Date.now()
      try {
        const frames = await framesOf({ ...studio, shot: ALL[id], times, size, clean: argv.includes('--clean'), mobile: argv.includes('--mobile'), log })
        const dir = join(out, id)
        rmSync(dir, { recursive: true, force: true })
        mkdirSync(dir, { recursive: true })
        for (const f of frames) writeFileSync(join(dir, `${f.ms}.png`), f.png)
        await contactSheet(frames, join(out, `${id}.jpg`), size.h > size.w ? { cols: 8, width: 240 } : {})
        log.ok(`${id}: ${frames.length} frames, ${((Date.now() - t0) / 1000).toFixed(0)} s`)
      } catch (e) { bad++; log.error(`${id}: ${e.message}`) }
    }
  } finally { await studio.close() }
  process.exit(bad ? 1 : 0)
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
