#!/usr/bin/env node
// ─── node tools/gamesnacks/e2e.mjs [--out dir] [--headed] ───────────────────
//
// Boots the PACKED upload (dist-gamesnacks/upload) inside `preview.mjs` — the
// sandboxed frame + emulated SDK — in a private headless Chrome and proves the
// GameSnacks contract end to end:
//
//   1. firstFrameReady, then ready, each once, ready < 15 s
//   2. Web Storage in memory-only mode; no IndexedDB, no native storage, no
//      Page Visibility API, no Pointer Lock, no dialogs, no popups
//   3. no request leaves the preview origin; no 404 on the case-sensitive server
//   4. host pause → visible paused state and a save to GameSnacks.storage;
//      host resume → unpaused
//   5. platform audio subscribed (initial value read)
//   6. reload → the save is read back from GameSnacks.storage
//   7. 9:16 portrait and 16:9 landscape both render and track the frame size
//
// Private browser (fresh --user-data-dir), --mute-audio, Pointer Lock
// stubbed. Screenshots land in --out (default: dist-gamesnacks/e2e).

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { startPreview } from './preview.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(here, '..', '..')
const require = createRequire(join(ROOT, 'package.json'))
const { chromium } = require('playwright-core')

const args = process.argv.slice(2)
const opt = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback }
const OUT = resolve(ROOT, opt('--out', 'dist-gamesnacks/e2e'))
const HEADED = args.includes('--headed')
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const STATE_KEY = 'castle_boom_state'

mkdirSync(OUT, { recursive: true })
const results = []
const check = (ok, name, detail = '') => {
  results.push({ ok, name, detail })
  console.log(`   ${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  ${detail}` : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const preview = await startPreview({ port: 0 })
const profile = mkdtempSync(join(tmpdir(), 'gs-e2e-'))
const browser = await chromium.launchPersistentContext(profile, {
  executablePath: CHROME,
  headless: !HEADED,
  args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', ...(args.includes('--swiftshader') ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] : [])],
  viewport: { width: 405, height: 720 },
  deviceScaleFactor: 2,
  // English: the language GameSnacks requires, and the one review sees first.
  locale: 'en-US',
  hasTouch: true,
  isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
})

try {
  // Pointer Lock would grab the mouse of whoever runs this; the emulator still
  // records the call as a violation (it wraps whatever is installed here).
  await browser.addInitScript(() => {
    if (window.Element) Element.prototype.requestPointerLock = function () { return Promise.resolve() }
  })
  const page = browser.pages()[0] ?? await browser.newPage()
  const external = []
  page.on('request', (r) => {
    const u = r.url()
    if (u.startsWith('data:') || u.startsWith('blob:')) return
    if (!u.startsWith(preview.url)) external.push(u)
  })
  const consoleErrors = []
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
  page.on('pageerror', (e) => consoleErrors.push(String(e)))

  await page.goto(preview.url + '?nopanel', { waitUntil: 'domcontentloaded' })
  const title = await page.title()
  if (!title.includes('GameSnacks preview')) throw new Error(`port ${preview.port} serves "${title}", not this preview`)

  const host = () => page.evaluate(() => ({
    events: window.__gsHost.events.map((e) => ({ t: e.t, type: e.type, data: e.data })),
    violations: window.__gsHost.violations,
    store: window.__gsHost.storage.dump()
  }))
  const frame = () => page.frames().find((f) => f.url().includes('/game/'))
  const waitEvent = async (type, timeoutMs, from = 0) => {
    const t0 = Date.now()
    while (Date.now() - t0 < timeoutMs) {
      const h = await host()
      const e = h.events.slice(from).find((x) => x.type === type)
      if (e) return e
      await sleep(250)
    }
    return null
  }

  // ── 1. Boot ────────────────────────────────────────────────────────────
  console.log('── boot (portrait 405x720) ──')
  const t0 = Date.now()
  const ff = await waitEvent('game.firstFrameReady', 30000)
  const ready = await waitEvent('game.ready', 45000)
  const bootMs = Date.now() - t0
  check(!!ff, 'firstFrameReady sent', ff ? `${ff.t} ms after the SDK was installed` : 'never')
  check(!!ready, 'ready sent', ready ? `${ready.t} ms; ${bootMs} ms wall` : 'never')
  check(!!ready && ready.t < 15000, 'playable within 15 s', ready ? `${ready.t} ms (local server, headless)` : '')
  let h = await host()
  const ffCount = h.events.filter((e) => e.type === 'game.firstFrameReady').length
  const readyCount = h.events.filter((e) => e.type === 'game.ready').length
  check(ffCount === 1 && readyCount === 1, 'each sent once', `firstFrameReady ${ffCount}×, ready ${readyCount}×`)
  check(h.events.some((e) => e.type === 'game.onPause:subscribed') && h.events.some((e) => e.type === 'game.onResume:subscribed'), 'onPause / onResume subscribed')
  check(h.events.some((e) => e.type === 'audio.isEnabled') && h.events.some((e) => e.type === 'audio.subscribe'), 'platform audio: initial value read and subscribed')
  const shim = await frame().evaluate(() => window.__storageShim)
  check(shim?.mode === 'memory-only' && !!shim.localStorage && !!shim.sessionStorage, 'Web Storage swapped for memory before the game ran', JSON.stringify(shim))
  await sleep(1500)
  await page.screenshot({ path: join(OUT, 'portrait-boot.png') })

  // ── 4. Pause / resume ──────────────────────────────────────────────────
  console.log('── host pause / resume ──')
  const before = (await host()).events.length
  await frame().evaluate(() => window.__gsEmu.pause())
  await sleep(1200)
  const pausedClass = await frame().evaluate(() => !!document.querySelector('.platform-paused'))
  check(pausedClass, 'paused state shown on host pause')
  const saved = await waitEvent('storage.setItem', 4000, before)
  h = await host()
  check(!!saved || STATE_KEY in h.store, 'save written to GameSnacks.storage', `${Object.keys(h.store).join(', ') || 'nothing stored'}`)
  await page.screenshot({ path: join(OUT, 'portrait-paused.png') })
  await frame().evaluate(() => window.__gsEmu.resume())
  await sleep(800)
  const stillPaused = await frame().evaluate(() => !!document.querySelector('.platform-paused'))
  check(!stillPaused, 'unpaused on host resume')

  // Audio toggle round trip (the game must not throw).
  await frame().evaluate(() => { window.__gsEmu.setAudio(false); window.__gsEmu.setAudio(true) })

  // ── 6. Reload → the save comes back ───────────────────────────────────
  console.log('── reload ──')
  const storedBefore = (await host()).store
  const from = (await host()).events.length
  await frame().evaluate(() => location.reload())
  const read = await (async () => {
    const t1 = Date.now()
    while (Date.now() - t1 < 30000) {
      const hh = await host()
      const e = hh.events.slice(from).find((x) => x.type === 'storage.getItem' && x.data?.key === STATE_KEY)
      if (e) return e
      await sleep(250)
    }
    return null
  })()
  check(!!read && read.data.found === true, 'save read back from GameSnacks.storage after reload', read ? JSON.stringify(read.data) : 'state key never read')
  await waitEvent('game.ready', 45000, from)
  const storedAfter = (await host()).store
  check(STATE_KEY in storedAfter && (storedAfter[STATE_KEY]?.length ?? 0) >= Math.min(storedBefore[STATE_KEY]?.length ?? 0, 1), 'save still present after the reboot')

  // ── 7. Landscape ──────────────────────────────────────────────────────
  console.log('── landscape 1280x720 ──')
  await page.setViewportSize({ width: 1280, height: 720 })
  await sleep(1500)
  const dims = await frame().evaluate(() => {
    const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]
    return { inner: [innerWidth, innerHeight], canvas: c ? [c.clientWidth, c.clientHeight, c.width, c.height] : null }
  })
  check(dims.inner[0] === 1280 && dims.inner[1] === 720, 'frame resized with the host', JSON.stringify(dims))
  await page.screenshot({ path: join(OUT, 'landscape.png') })
  await page.setViewportSize({ width: 405, height: 720 })
  await sleep(1200)
  await page.screenshot({ path: join(OUT, 'portrait-again.png') })

  // ── 2/3. Rules ─────────────────────────────────────────────────────────
  console.log('── rules ──')
  h = await host()
  check(h.violations.length === 0, 'no rule violations', h.violations.map((v) => `${v.rule}${v.detail ? ` (${v.detail})` : ''}`).slice(0, 10).join('; '))
  check(external.length === 0, 'no request left the preview origin', external.slice(0, 5).join(', '))
  check(preview.notFound.length === 0, 'no 404 on the case-sensitive server', preview.notFound.slice(0, 8).join(', '))
  const relevantErrors = consoleErrors.filter((e) => !/WebGL|GPU stall|swiftshader/i.test(e))
  check(relevantErrors.length === 0, 'no console errors', relevantErrors.slice(0, 5).join(' | '))

  writeFileSync(join(OUT, 'events.json'), JSON.stringify({ events: h.events, violations: h.violations, external, notFound: preview.notFound, consoleErrors, store: Object.fromEntries(Object.entries(h.store).map(([k, v]) => [k, `${v.length} chars`])) }, null, 2))
} finally {
  await browser.close().catch(() => {})
  await preview.close()
  rmSync(profile, { recursive: true, force: true })
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed. Screenshots and the event log: ${OUT}`)
process.exit(failed.length ? 1 : 0)
