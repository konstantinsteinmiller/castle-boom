#!/usr/bin/env node
/**
 * Poki playtest-recording probe: runs POKI'S OWN recorder (the PokiSDK core, `?playtest=2`) on a local build and saves the frames
 * its video encoder is fed, so a black or incomplete recording is caught here instead of in ten real playtest videos.
 *
 *   node tools/poki-recorder/probe.mjs [--dist dist] [--profile desktop|phone|all] [--secs 30] [--out <dir>] [--no-play]
 *
 * How it works. The SDK loads its recorder as a blob Worker that composites the source canvas(es) it picked (or that the game
 * named with `PokiSDK.playtestSetCanvas`) plus an optional HTML-capture bitmap into an OffscreenCanvas, encodes that with
 * WebCodecs and streams it to wss://playtest-recorder.poki.io. This probe swaps the worker for the same source with
 *   - a fake WebSocket (nothing leaves the machine; it opens immediately and swallows every packet),
 *   - a no-op VideoEncoder (no codec dependency in headless Chrome),
 *   - and a snapshot loop that posts the worker's composited canvas back as a PNG every `SNAP_MS`.
 * That canvas is exactly what Poki encodes. Each snapshot is scored against screenshots of the page of the same moment: the whole picture
 * (mean difference and worst cell on a small thumbnail, share of black) and every piece of INTERFACE on its own (buttons, bars, banners,
 * cards): a film of the battle alone looks right as a whole and is useless. The game paints both itself (src/utils/pokiRecording.ts);
 * Poki's own DOM snapshots are not used, they freeze the game for 0.5 to 3 s each.
 *
 * Exit code 0 = every profile's recording matches the screen; 1 = at least one does not (or the recorder never started).
 */
import { chromium } from 'playwright-core'
import http from 'node:http'
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import os, { tmpdir } from 'node:os'
import { join, resolve, extname, normalize } from 'node:path'

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : d }
const flag = (k) => process.argv.includes(`--${k}`)
const DIST = resolve(arg('dist', 'dist'))
const SECS = +arg('secs', 30)
const OUT = resolve(arg('out', join(tmpdir(), `poki-rec-probe-${Date.now()}`)))
const PLAY = !flag('no-play')
/** full = the real recorder; nohtml = the recorder without its DOM snapshots; none = no recorder (fps baseline) */
const MODE = arg('mode', 'full')
/** --stage <results|workshop>: that card instead of the pause menu at the end (needs --url to a dev server, which has the handle) */
const STAGE = arg('stage', '')
/** --url http://host:port : probe an already running server (a dev server) */
const URL_ARG = arg('url', '')
/** --cpu N: throttle the main thread N x (a weak playtester PC is 3-6 x slower than a dev machine) */
const CPU = +arg('cpu', 1)
/** --fps: only the game's frame rate while Poki films it, 3 s after the throttle set in: no screenshots, no picture export, which
 *  weigh more than what is measured. Compare builds in turns (A B A B): single runs scatter. */
const FPS_ONLY = flag('fps')
const SNAP_MS = FPS_ONLY ? 1e9 : 2500
/** Worst 12 px cell a recorded frame may differ from the screen by (0..1). The DOM layer is up to ~2 s older than the canvas
 *  layer, so moving pieces differ a little; a layer covering the playfield, or a black hole, differs by far more. */
const WORST_CELL = +arg('worst-cell', 0.3)
/** a frame this soon after the screen changed is a transition (the DOM layer is one snapshot behind by design), not the steady state */
const FRESH_MS = +arg('fresh-ms', 3000)
const INPUT_GAP_MS = +arg('input-gap-ms', 2500)
const INPUT_FRESH_MS = 1500
const PROFILES = {
  desktop: { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.25, isMobile: false, hasTouch: false },
  phone: {
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
  }
}
const which = arg('profile', 'all')
const profiles = which === 'all' ? Object.keys(PROFILES) : [which]

// ── the recorder-worker patch ────────────────────────────────────────────────
const WORKER_PRELUDE = `
self.WebSocket = class { constructor () { this.OPEN = 1; this.CLOSED = 3; this.readyState = 0; this.l = {}; setTimeout(() => { this.readyState = 1; (this.l.open || []).forEach(f => f({})) }, 10) }
  addEventListener (t, f) { (this.l[t] = this.l[t] || []).push(f) } removeEventListener () {} send () { self.__sent = (self.__sent || 0) + 1 } close () { this.readyState = 3 } };
self.VideoEncoder = class { static async isConfigSupported (c) { return { supported: true, config: c } } constructor () {} configure () {} encode () { self.__encoded = (self.__encoded || 0) + 1 } async flush () {} close () {} };
`
const WORKER_POSTLUDE = `
;drawClick = function () {}; setInterval(() => { showMouseCursor = false }, 50); // the recorder's own pointer overlay: not the game, and not on a screenshot
setInterval(async () => { try { if (!canvas || !started) return; const b = await canvas.convertToBlob({ type: 'image/png' });
  postMessage({ type: '__probeSnap', at: Date.now(), w: canvas.width, h: canvas.height, html: !!htmlBitmap, htmlSize: htmlBitmap ? htmlBitmap.width + 'x' + htmlBitmap.height : '', served: htmlSequence, sources: latestFrames.filter(Boolean).length, encoded: self.__encoded || 0, png: await b.arrayBuffer() })
} catch (e) { postMessage({ type: '__probeErr', e: String(e) }) } }, ${SNAP_MS});
`
const INIT = `(() => {
  window.__poki_no_ads = true // the SDK's no-ads mode: init() resolves at once and, with ?playtest=2&game_id, starts the recorder
  const R = window.__probe = { snaps: [], errs: [], sources: [], workerPatched: false, ft: [] }
  // the game's own frame rate while it is being recorded (the SDK's DOM snapshots run on the main thread)
  const tick = (t) => { R.ft.push(t); if (R.ft.length > 20000) R.ft.splice(0, 10000); requestAnimationFrame(tick) }
  requestAnimationFrame(tick)
  R.lt = []
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) R.lt.push([e.startTime, e.duration]) }).observe({ type: 'longtask', buffered: true }) } catch {}
  R.fps = (fromMs = 10000) => {
    const f = R.ft.filter((t) => t > fromMs)
    if (f.length < 2) return { avg: 0, worstMs: 0, over100ms: 0 }
    let worst = 0, over = 0
    for (let i = 1; i < f.length; i++) { const d = f[i] - f[i - 1]; worst = Math.max(worst, d); if (d > 100) over++ }
    const span = (f[f.length - 1] - f[0]) / 1000
    const lt = R.lt.filter(([s]) => s > fromMs).reduce((a, [, d]) => a + d, 0)
    return { avg: +((f.length - 1) / span).toFixed(1), worstMs: Math.round(worst), over100ms: over, longTaskMsPerSec: Math.round(lt / span) }
  }
  const OW = window.Worker
  function W (url, opts) {
    try {
      if (String(url).startsWith('blob:')) {
        const x = new XMLHttpRequest(); x.open('GET', url, false); x.send()
        const src = x.responseText
        if (src.includes('playtest-recorder.poki.io')) {
          R.workerPatched = true
          const u = URL.createObjectURL(new Blob([${JSON.stringify(WORKER_PRELUDE)} + src + ${JSON.stringify(WORKER_POSTLUDE)}], { type: 'text/javascript' }))
          const w = new OW(u, opts)
          w.addEventListener('message', (e) => { const d = e.data; if (d && d.type === '__probeSnap') R.snaps.push(d); else if (d && d.type === '__probeErr') R.errs.push(d.e) })
          return w
        }
      }
    } catch (e) { R.errs.push('worker patch: ' + e) }
    return new OW(url, opts)
  }
  W.prototype = OW.prototype
  window.Worker = W
  if (${JSON.stringify(MODE)} === 'nohtml') {
    // the SDK object is replaced when the core loads: neuter the DOM-snapshot call on every PokiSDK that is installed
    // (patched on every read: the loader shim assigns its methods only after the object is installed)
    let cur
    const noop = () => {}
    Object.defineProperty(window, 'PokiSDK', { configurable: true, get: () => { try { if (cur && cur.playtestCaptureHtmlOnce !== noop) cur.playtestCaptureHtmlOnce = noop } catch {} return cur }, set: (v) => { cur = v } })
  }
  const cs = HTMLCanvasElement.prototype.captureStream
  HTMLCanvasElement.prototype.captureStream = function (...a) {
    const r = this.getBoundingClientRect()
    R.sources.push({ cls: this.className, id: this.id, w: this.width, h: this.height, rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] })
    return cs.apply(this, a)
  }
})()`

// ── static server for the build (random port; the title is checked so a stale server can't answer for us) ───────
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json' }
const serve = () => new Promise((ok) => {
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || '/').split('?')[0])
    if (p.endsWith('/')) p += 'index.html'
    const f = normalize(join(DIST, p))
    if (!f.startsWith(DIST) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404); return res.end() }
    res.writeHead(200, { 'content-type': TYPES[extname(f).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' })
    createReadStream(f).pipe(res)
  })
  srv.listen(0, '127.0.0.1', () => ok(srv))
})

/**
 * In-page: score a recorder frame against the screen on 96 px-wide thumbnails (12 px cells). The two pictures are not of the same
 * instant and the battle moves, so each cell is judged against the best of the screens since `since`. With recB64 null it only
 * keeps the screenshot.
 */
const SCORE = async ([recB64, shotB64, live = [], now = 0, since = 0, mime = 'image/png', parts = []]) => {
  const bm = async (b64, m) => createImageBitmap(await (await fetch(`data:${m};base64,` + b64)).blob())
  const shot = await bm(shotB64, mime)
  const W = 96, H = Math.max(8, Math.round(96 * shot.height / shot.width))
  const px = (b) => { const c = new OffscreenCanvas(W, H), g = c.getContext('2d'); g.drawImage(b, 0, 0, W, H); return g.getImageData(0, 0, W, H).data }
  const hist = (window.__probeShots ||= [])
  const s = px(shot)
  hist.push({ t: now, s })
  while (hist.length && hist[0].t < now - 60000) hist.shift()
  if (!recB64) return null
  const rec = await bm(recB64, 'image/png')
  const a = px(rec)
  const C = 12, cols = Math.ceil(W / C), rows = Math.ceil(H / C)
  // per cell of a 12 px grid: a whole-frame mean forgives a covered playfield on a dark page, the worst cell does not
  const cellsOf = (ref) => {
    const cell = new Float64Array(cols * rows), cellN = new Float64Array(cols * rows)
    for (let i = 0; i < a.length; i += 4) {
      const d = (Math.abs(a[i] - ref[i]) + Math.abs(a[i + 1] - ref[i + 1]) + Math.abs(a[i + 2] - ref[i + 2])) / 3
      const p = i / 4, k = Math.floor((p / W) / C) * cols + Math.floor((p % W) / C)
      cell[k] += d; cellN[k]++
    }
    for (let k = 0; k < cell.length; k++) cell[k] = cellN[k] ? cell[k] / cellN[k] / 255 : 0
    return { cell, cellN }
  }
  const nowC = cellsOf(s)
  const best = Float64Array.from(nowC.cell)
  for (const h of hist) if (h.t >= since && h.s !== s && h.s.length === s.length) { const c = cellsOf(h.s).cell; for (let k = 0; k < best.length; k++) if (c[k] < best[k]) best[k] = c[k] }
  let dark = 0, shotDark = 0
  for (let i = 0; i < a.length; i += 4) { if (a[i] + a[i + 1] + a[i + 2] < 24) dark++; if (s[i] + s[i + 1] + s[i + 2] < 24) shotDark++ }
  const n = a.length / 4
  // the interface, piece by piece: the share of its pixels that are the same colour in the film (against the best of the recent screens)
  let ui = null
  if (parts.length) {
    const W2 = Math.min(480, Math.round(rec.width * 0.75)), H2 = Math.round(W2 * shot.height / shot.width)
    const px2 = (b) => { const c = new OffscreenCanvas(W2, H2), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0, W2, H2); return g.getImageData(0, 0, W2, H2).data }
    const A = px2(rec), B = px2(shot)
    ui = parts.map(([l, t, r, b, name]) => {
      let n = 0, same = 0
      for (let y = Math.max(0, Math.floor(t * H2)); y < Math.min(H2, b * H2); y++) for (let x = Math.max(0, Math.floor(l * W2)); x < Math.min(W2, r * W2); x++) {
        const i = (y * W2 + x) * 4; n++
        // (the nearest neighbours count too: the film is smaller than the screen, a thin line lands a pixel beside itself)
        let best = 999
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const j = (Math.min(H2 - 1, Math.max(0, y + dy)) * W2 + Math.min(W2 - 1, Math.max(0, x + dx))) * 4
          best = Math.min(best, Math.abs(A[i] - B[j]) + Math.abs(A[i + 1] - B[j + 1]) + Math.abs(A[i + 2] - B[j + 2]))
        }
        if (best < 90) same++
      }
      return [name, n > 11 ? +(same / n).toFixed(2) : 1]
    })
  }
  // cells under a LIVE part (data-rec-live: painted into the source canvas every frame, so it cannot be stale) only differ by the
  // moment each image was taken, like the 3D scene: the pressing hand is a different pose 200 ms later. They count in the mean only.
  const isLive = (k) => { const cx = ((k % cols) + 0.5) * C / W, cy = (Math.floor(k / cols) + 0.5) * C / H; return live.some(([l, t, r, b]) => cx >= l && cx <= r && cy >= t && cy <= b) }
  const score = (cell) => {
    let sum = 0, worst = 0
    for (let k = 0; k < cell.length; k++) { sum += cell[k] * nowC.cellN[k]; if (nowC.cellN[k] && !isLive(k)) worst = Math.max(worst, cell[k]) }
    return [+(sum / n).toFixed(3), +worst.toFixed(3)]
  }
  const [diff, worstCell] = score(best), [diffNow, worstNow] = score(nowC.cell)
  return { ui, diff, worstCell, diffNow, worstNow, dark: +(dark / n).toFixed(3), shotDark: +(shotDark / n).toFixed(3) }
}
/** The film may trail the screen by this much (the painter runs a few times a second, the snapshot itself takes a moment). */
const LAG_MS = +arg('lag-ms', 900)
/** A piece of interface is in the film when this share of it looks the same; so many of all pieces have to be. */
const PIECE_OK = 0.7
const PIECES = 0.85
const HIST_MS = 400

/** In-page: the middle of the button an open card, result or chest wants pressed (null: the battle is on). */
const PRESS = () => {
  for (const m of document.querySelectorAll('[role="dialog"], .f-modal')) {
    if (!m.getClientRects().length) continue
    const b = [...m.querySelectorAll('button')].filter((e) => !e.disabled && e.getClientRects().length).pop()
    if (b) { const q = b.getBoundingClientRect(); return [q.x + q.width / 2, q.y + q.height / 2] }
  }
  return null
}

/**
 * In-page: every painted piece of interface on show, as shares of the window. Only those that have stood where and as they are for
 * a second and a half: the film shows the interface a few times a second, a button that has just changed is not a fault.
 */
const PARTS = () => {
  const now = performance.now(), was = window.__probeParts ?? new Map(), is = new Map()
  const all = [...document.querySelectorAll('.scene-root button, .stat-bar, .scene-root img, .f-modal__ribbon, .battle-banner, .f-modal__frame')].filter((e) => {
          if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false
          for (let p = e; p; p = p.parentElement) { if (p.getAnimations().some((a) => a.playState === 'running')) return false; if (+getComputedStyle(p).opacity < 0.95) return false }
          const q = e.getBoundingClientRect(), top = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2)
          return q.width > 8 && q.height > 8 && q.x >= 0 && q.y >= 0 && q.right <= innerWidth && q.bottom <= innerHeight && (!top || e.contains(top) || top.contains(e))
        }).map((e) => { const q = e.getBoundingClientRect(); return [q.left / innerWidth, q.top / innerHeight, q.right / innerWidth, q.bottom / innerHeight, `${e.tagName.toLowerCase()}.${String(e.className).split(' ').slice(0, 2).join('.')}`] })
  for (const p of all) { const key = p[4] + p.slice(0, 4).map((v) => Math.round(v * 200)).join(); p.push(was.get(key) ?? now); is.set(key, p[5]) }
  window.__probeParts = is
  return all.filter((p) => now - p[5] > 1500)
}

const run = async (name, srv) => {
  const prof = PROFILES[name]
  const dir = join(OUT, name); mkdirSync(dir, { recursive: true })
  const userDataDir = mkdtempSync(join(tmpdir(), 'poki-rec-'))
  const ctx = await chromium.launchPersistentContext(userDataDir, {
    executablePath: CHROME, headless: true, ...prof,
    // --gpu: the machine's real GPU (fps numbers like a player's); default: SwiftShader, which runs on any CI box
    args: ['--autoplay-policy=no-user-gesture-required', ...(flag('gpu') ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-gl=angle', '--enable-unsafe-swiftshader'])]
  })
  const result = { profile: name, ok: false, frames: [], sources: [], notes: [] }
  try {
    const page = ctx.pages()[0] || await ctx.newPage()
    await page.addInitScript(INIT)
    // Only once the recorder runs: its support check has one second, and a throttled page misses it. A run without the recorder then
    // looks like a fast one (31 Dec 2026: a wrong "old build" baseline).
    let slowed = CPU <= 1
    const slow = async () => { if (slowed) return; slowed = true; const t = await ctx.newCDPSession(page); await t.send('Emulation.setCPUThrottlingRate', { rate: CPU }); result.from = await page.evaluate(() => performance.now()) + 3000 }
    if (CPU > 1) { if (MODE === 'none') setTimeout(() => void slow().catch(() => {}), 6000); else page.on('console', (m) => { if (/start recording/.test(m.text())) setTimeout(() => void slow().catch(() => {}), 1500) }) }
    const navAt = Date.now()
    page.on('console', (m) => { const t = m.text(); if (/PLAYTEST/i.test(t)) result.notes.push(`[${((Date.now() - navAt) / 1000).toFixed(1)}s] ${t.slice(0, 120)}`) })
    let histAt = 0
    const port = srv ? srv.address().port : 0
    await page.goto(`${URL_ARG || `http://127.0.0.1:${port}`}/${MODE === 'none' ? '' : '?playtest=2&game_id=probe&game_version_id=probe'}`, { waitUntil: 'load' })
    const title = await page.title()
    if (!/Castle Boom/i.test(title)) throw new Error(`served page is "${title}", not this game`)
    const t0 = Date.now()
    const W = prof.viewport.width, H = prof.viewport.height
    const tap = async (x, y) => { if (prof.hasTouch) await page.touchscreen.tap(x, y); else { await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(60); await page.mouse.up() } }
    const drag = async (x1, y1, x2, y2) => { await page.mouse.move(x1, y1); await page.mouse.down(); for (let i = 1; i <= 14; i++) { await page.mouse.move(x1 + (x2 - x1) * i / 14, y1 + (y2 - y1) * i / 14); await page.waitForTimeout(16) } await page.waitForTimeout(250); await page.mouse.up() }
    let seen = 0
    // when the screen last changed (a mentor box opened or closed, a panel came up): the recorder's DOM layer lags that by one snapshot
    let screenKey = '', screenAt = 0
    // the bot's last press: the coach hides while a draw is held, so a frame sampled right after one is a transition too
    let inputAt = 0
    let paused = false
    // --cpuprofile: a V8 profile of the main thread from 12 s on, summarised by self time (where a snapshot's cost goes)
    const cdp = flag('cpuprofile') ? await ctx.newCDPSession(page) : null
    let profiling = false
    while (Date.now() - t0 < SECS * 1000) {
      if (cdp && !profiling && Date.now() - t0 > 12000) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); profiling = true }
      // a volley every few seconds, like a player who aims: at the castle, or on whatever button a card or a result holds out
      // the last seconds belong to the pause menu: a card must be in the film as well
      if (PLAY && !paused && Date.now() - t0 > (SECS - 8) * 1000) {
        if (STAGE) { await page.evaluate((m) => { window.__game.flow.modal = m }, STAGE); paused = true; inputAt = Date.now(); continue }
        const b = await page.evaluate(() => { const q = [...document.querySelectorAll('.f-hud-button')].pop()?.getBoundingClientRect(); return q ? [q.x + q.width / 2, q.y + q.height / 2] : null })
        if (b) { await tap(b[0], b[1]); paused = true; inputAt = Date.now() }
      }
      if (PLAY && !paused && Date.now() - t0 > 6000 && Date.now() - inputAt > INPUT_GAP_MS) {
        const b = await page.evaluate(PRESS)
        if (b) await tap(b[0], b[1])
        else if (prof.hasTouch) {
          await tap(W * (0.35 + Math.random() * 0.3), H * (0.3 + Math.random() * 0.15))
          await page.waitForTimeout(150)
          const f = await page.evaluate(() => { const e = document.querySelector('.fire-button, .fire, [data-fire]'); if (!e) return null; const q = e.getBoundingClientRect(); return [q.x + q.width / 2, q.y + q.height / 2] })
          if (f) await tap(f[0], f[1])
        } else await tap(W * (0.4 + Math.random() * 0.25), H * (0.3 + Math.random() * 0.2))
        inputAt = Date.now()
      }
      await page.waitForTimeout(400)
      if (!FPS_ONLY) await page.evaluate(PARTS)
      const key = await page.evaluate(() => [...document.querySelectorAll('[role="dialog"], .f-modal, .battle-loading, .banner')].filter((e) => e.getClientRects().length).map((e) => e.className + (e.textContent || '').slice(0, 40)).join('|'))
      if (key !== screenKey) { screenKey = key; screenAt = Date.now() }
      if (FPS_ONLY) continue
      if (MODE === 'none') { // same screenshot load as a recorded run, so the fps numbers compare
        if (Date.now() - (run.lastShot || 0) > SNAP_MS) { run.lastShot = Date.now(); await page.screenshot({ type: 'png' }) }
        continue
      }
      const snaps = await page.evaluate(() => window.__probe.snaps.length)
      // the screen between recorder frames too (cheap: css pixels, jpeg): the HUD snapshot may have been taken between two samples
      if (snaps <= seen && Date.now() - histAt >= HIST_MS) {
        histAt = Date.now()
        const h = (await page.screenshot({ type: 'jpeg', quality: 70, scale: 'css' })).toString('base64')
        await page.evaluate(SCORE, [null, h, [], Date.now(), 0, 'image/jpeg'])
      }
      if (snaps > seen) {
        // the newest recorder frame and the screen right now
        const shot = (await page.screenshot({ type: 'png' })).toString('base64')
        const rec = await page.evaluate(async () => {
          const s = window.__probe.snaps[window.__probe.snaps.length - 1]
          const u8 = new Uint8Array(s.png); let bin = ''; for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000))
          return { at: s.at, b64: btoa(bin), w: s.w, h: s.h, html: s.html, htmlSize: s.htmlSize, sources: s.sources, encoded: s.encoded }
        })
        seen = snaps
        const parts = await page.evaluate(PARTS)
        histAt = Date.now()
        const score = await page.evaluate(SCORE, [rec.b64, shot, [], Date.now(), rec.at - LAG_MS, 'image/png', parts])
        const i = result.frames.length
        writeFileSync(join(dir, `rec-${String(i).padStart(2, '0')}.png`), Buffer.from(rec.b64, 'base64'))
        writeFileSync(join(dir, `screen-${String(i).padStart(2, '0')}.png`), Buffer.from(shot, 'base64'))
        result.frames.push({ t: +((Date.now() - t0) / 1000).toFixed(1), video: `${rec.w}x${rec.h}`, fresh: Date.now() - screenAt < FRESH_MS || Date.now() - inputAt < INPUT_FRESH_MS, ...score })
      }
    }
    if (profiling) {
      const { profile } = await cdp.send('Profiler.stop')
      writeFileSync(join(dir, 'main.cpuprofile'), JSON.stringify(profile))
      const dt = new Map()
      for (let i = 0; i < profile.samples.length; i++) dt.set(profile.samples[i], (dt.get(profile.samples[i]) || 0) + (profile.timeDeltas[i] || 0))
      const self = new Map()
      for (const n of profile.nodes) {
        const cf = n.callFrame, key = `${cf.functionName || '(anon)'}  ${(cf.url || '').split('/').pop().slice(0, 40)}:${cf.lineNumber}:${cf.columnNumber}`
        self.set(key, (self.get(key) || 0) + (dt.get(n.id) || 0))
      }
      const total = [...self.values()].reduce((a, b) => a + b, 0)
      result.cpu = [...self].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, us]) => `${(us / 1000).toFixed(0).padStart(6)} ms  ${(100 * us / total).toFixed(1).padStart(5)}%  ${k}`)
    }
    if (flag('trace')) { // per second: rAF frames and long-task ms (where the main thread was busy, from page load)
      const tr = await page.evaluate(() => { const P = window.__probe, o = []; for (let s = 0; s < 40; s++) o.push([s, P.ft.filter((t) => t >= s * 1000 && t < (s + 1) * 1000).length, Math.round(P.lt.filter(([t]) => t >= s * 1000 && t < (s + 1) * 1000).reduce((a, [, d]) => a + d, 0))]); return o })
      console.log(['  second: frames / long-task ms', ...tr.map(([s, f, l]) => `    ${String(s).padStart(2)}s  ${String(f).padStart(3)} fr  ${String(l).padStart(5)} ms`)].join('\n'))
    }
    const probe = await page.evaluate(() => ({ patched: window.__probe.workerPatched, errs: window.__probe.errs, sources: window.__probe.sources }))
    result.sources = probe.sources
    if (!probe.patched) result.notes.push('the recorder worker never started (no PLAYTEST worker was created)')
    if (probe.errs.length) result.notes.push(...probe.errs.map(e => 'worker: ' + e))
    // judged on the frames after the game is up (the first ~8 s are the loader)
    if (FPS_ONLY) { result.fps = await page.evaluate((f) => window.__probe.fps(f), result.from ?? 8000); result.ok = probe.patched || MODE === 'none'; return result }
    if (MODE === 'none') { result.fps = await page.evaluate(() => window.__probe.fps()); result.ok = true; return result }
    // from 8 s on the loader is through
    const judged = result.frames.filter(f => f.t > 8)
    const blackish = (f) => f.dark > f.shotDark + 0.04
    // (a volley's flash is on the screen and gone between the two pictures: the steady frames decide)
    const off = judged.filter(f => !f.fresh && (f.diff > 0.09 || f.worstCell > WORST_CELL))
    const bad = [...judged.filter(blackish), ...(off.length > judged.length * 0.5 ? off : [])]
    if (off.length && !bad.length) result.notes.push(`${off.length} of ${judged.length} frame(s) differ in a fast moment`)
    const seenParts = new Map()
    for (const f of judged) for (const [name, share] of f.ui || []) { const e = seenParts.get(name) || [0, 0]; e[0]++; if (share >= PIECE_OK) e[1]++; seenParts.set(name, e) }
    const all = [...seenParts.values()].reduce((a, [n, k]) => [a[0] + n, a[1] + k], [0, 0])
    result.ui = { pieces: all[0], filmed: all[1], missing: [...seenParts].filter(([, [n, k]]) => k < n * PIECES).map(([name, [n, k]]) => `${name} ${k}/${n}`) }
    const card = judged.some(f => (f.ui || []).some(([name, share]) => name.includes('f-modal') && share >= PIECE_OK))
    if (PLAY && !card) result.notes.push('no card in the film (the pause menu at the end)')
    const uiOk = all[0] >= 10 && all[1] >= all[0] * PIECES && (card || !PLAY)
    if (!uiOk) result.notes.push(`the interface is not in the film: ${all[1]} of ${all[0]} pieces`)
    const fps = await page.evaluate(() => {
      const P = window.__probe, f = P.fps(), s = P.snaps
      // DOM snapshots the SDK delivered between the first worker frame after 10 s and the last one, and the main-thread
      // long-task time in that same window (worker stamps are epoch ms; long tasks are page time)
      const base = s.find((x) => x.at - performance.timeOrigin >= 10000), last = s[s.length - 1]
      if (!base || last === base) return f
      const a = base.at - performance.timeOrigin, b = last.at - performance.timeOrigin
      const lt = P.lt.filter(([st]) => st >= a && st <= b).reduce((m, [, d]) => m + d, 0)
      const n = (last.served || 0) - (base.served || 0)
      return { ...f, snapshots: n, msPerSnapshot: n > 0 ? Math.round(lt / n) : 0 }
    })
    result.fps = fps
    result.ok = probe.patched && judged.length > 0 && bad.length === 0 && uiOk
    if (!judged.length) result.notes.push('no recorder frame after 8 s')
  } catch (e) {
    result.notes.push('probe error: ' + (e && e.message || e))
  } finally {
    await ctx.close().catch(() => {})
    try { rmSync(userDataDir, { recursive: true, force: true }) } catch { /* locked profile files: harmless */ }
  }
  return result
}

/** Share of the machine's CPU that was busy over `ms` (0..1), from the OS counters. */
const cpuBusy = async (ms = 1000) => {
  const read = () => os.cpus().reduce((a, c) => { const t = Object.values(c.times).reduce((x, y) => x + y, 0); return [a[0] + t, a[1] + c.times.idle] }, [0, 0])
  const [t0, i0] = read()
  await new Promise((r) => setTimeout(r, ms))
  const [t1, i1] = read()
  return t1 > t0 ? 1 - (i1 - i0) / (t1 - t0) : 0
}
/**
 * The probe measures the SDK's recorder on a software-GL Chrome, so it is only as good as the CPU it gets: next to a dev server, a second browser or an encode
 * the game falls to 2 fps and each DOM snapshot to 8 s, and the layer check then fails on the machine, not the build. So before every run wait (up to
 * SETTLE_MAX s) until the machine has been quiet for three samples in a row.
 */
const SETTLE_MAX = +arg('settle-max', 120)
const settle = async (what) => {
  const t0 = Date.now()
  let calm = 0, said = false
  while (calm < 3 && Date.now() - t0 < SETTLE_MAX * 1000) {
    const busy = await cpuBusy(1000)
    calm = busy < 0.35 ? calm + 1 : 0
    if (calm < 3 && !said && Date.now() - t0 > 2500) { said = true; console.log(`(${what}: the machine is busy (${Math.round(busy * 100)} % CPU), waiting for it to settle before recording)`) }
  }
}
/** A run the machine starved: the game under 8 fps, or a DOM snapshot over 5 s (alone: ~20-28 fps and 1-2 s). Its verdict says nothing about the build. */
const starved = (r) => !!r.fps && r.fps.avg < 8
const TRIES = +arg('tries', 3)

const main = async () => {
  if (!URL_ARG && !existsSync(join(DIST, 'index.html'))) { console.error(`no build at ${DIST} (run: vite build --mode poki --base=./)`); process.exit(2) }
  mkdirSync(OUT, { recursive: true })
  const srv = URL_ARG ? null : await serve()
  const results = []
  try {
    for (const p of profiles) {
      let r
      for (let k = 1; k <= TRIES; k++) {
        await settle(p)
        r = await run(p, srv)
        if (r.ok) break
        // the SDK's support check gives its probe worker 1 s; on a loaded machine that times out ("not supported in this browser")
        const why = r.notes.some(n => /not supported in this browser/.test(n)) ? 'recorder support check timed out' : starved(r) ? `the machine starved the game (${r.fps.avg} fps)` : ''
        if (!why || k === TRIES) break
        console.log(`(${p}: ${why}, trying again ${k + 1}/${TRIES})`)
      }
      if (!r.ok && starved(r)) r.notes.push(`the machine starved this run (${r.fps.avg} fps after ${TRIES} tries): close dev servers and browsers and run it again`)
      results.push(r)
    }
  } finally { srv?.close() }
  writeFileSync(join(OUT, 'report.json'), JSON.stringify(results, null, 2))
  for (const r of results) {
    console.log(`\n${r.ok ? 'PASS' : 'FAIL'}  ${r.profile}  — recorder canvas sources: ${r.sources.map(s => `${s.cls || s.id || 'canvas'} ${s.rect.slice(2).join('x')}`).join(', ') || 'none (HTML capture only)'}`)
    for (const f of r.frames) console.log(`  t=${String(f.t).padStart(5)}s  video ${f.video}  diff ${f.diff}  worst cell ${f.worstCell}${f.worstNow != null && f.worstNow !== f.worstCell ? ` (vs this instant ${f.worstNow})` : ''}  black ${f.dark} (screen ${f.shotDark})${f.ui?.length ? `  ui ${f.ui.filter(([, k]) => k >= PIECE_OK).length}/${f.ui.length}` : ''}`)
    if (r.ui) console.log(`  interface: ${r.ui.filmed} of ${r.ui.pieces} pieces filmed${r.ui.missing.length ? `; weak: ${r.ui.missing.join(', ')}` : ''}`)
    if (r.fps) console.log(`  game while recorded: ${r.fps.avg} fps, worst frame ${r.fps.worstMs} ms, ${r.fps.over100ms} frames over 100 ms, long tasks ${r.fps.longTaskMsPerSec} ms/s${r.fps.snapshots ? `, ${r.fps.snapshots} DOM snapshots ≈ ${r.fps.msPerSnapshot} ms each` : ''}`)
    for (const n of r.notes.filter(n => !n.includes('playtestCaptureHtmlOnce(')).slice(0, 12)) console.log('  · ' + n)
    if (r.cpu) { console.log('  main-thread self time (top 25):'); for (const l of r.cpu) console.log('    ' + l) }
  }
  console.log(`\nframes + report: ${OUT}`)
  process.exit(results.every(r => r.ok) ? 0 : 1)
}
main()
