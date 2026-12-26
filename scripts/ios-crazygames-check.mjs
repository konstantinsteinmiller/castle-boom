#!/usr/bin/env node
/**
 * The iPhone on CrazyGames, staged in Chrome (#240): the game's CrazyGames
 * build in a frame on a page laid out like theirs, in the three situations of
 * the owner's pictures. Shown with the fix and without it.
 *
 *   npx vite --port 2092 --strictPort --mode crazy-web
 *   node scripts/ios-crazygames-check.mjs http://localhost:2092 <out dir>
 *
 * What stands in for iOS (as WebKit does it, checked in its source):
 *   · every frame gets the phone's whole safe area, wherever it lies
 *     (`env()` is replaced in the styles the frame loads);
 *   · in a frame `outerWidth` is the width of the whole page.
 * Not a phone: the last word has CrazyGames' QA tool on a real one.
 */
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'

const { chromium } = createRequire(import.meta.url)('playwright-core')
const [game = 'http://localhost:2092', out = '.'] = process.argv.slice(2)
mkdirSync(out, { recursive: true })

/** An iPhone 15 on its side, 852x393 pt. `frame`: x, y, w, h on the page. */
const CASES = {
  'website-chrome': { page: [788, 334], frame: [157, 0, 631, 334], env: { top: 0, right: 0, bottom: 21, left: 59 }, want: 0 },
  'app-window': { page: [852, 393], frame: [94, 0, 758, 393], env: { top: 0, right: 59, bottom: 21, left: 59 }, want: 0 },
  'app-fullscreen': { page: [852, 393], frame: [0, 0, 852, 393], env: { top: 0, right: 59, bottom: 21, left: 59 }, want: 59 }
}

const host = createServer((req, res) => {
  const c = CASES[new URL(req.url, 'http://x').searchParams.get('case')]
  if (!c) return void res.writeHead(404).end()
  const [x, y, w, h] = c.frame
  res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><body style="margin:0;background:#0f1014;overflow:hidden">
<div style="position:fixed;left:${x - 27}px;top:8px;width:22px;height:74px;border-radius:4px;background:#6842ff"></div>
<iframe id="game" allow="autoplay; fullscreen" style="position:fixed;border:0;left:${x}px;top:${y}px;width:${w}px;height:${h}px" src="${game}/?tier=medium#/?level=stage&sector=magnet&seed=0"></iframe>`)
})
await new Promise(r => host.listen(0, 'localhost', r))

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--mute-audio'] })
let bad = 0
const run = async ([name, c]) => {
  const ctx = await browser.newContext({
    viewport: { width: c.page[0], height: c.page[1] }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, locale: 'de-DE',
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
  })
  await ctx.addInitScript((w) => {
    Element.prototype.requestPointerLock = () => {}
    if (self !== top) Object.defineProperty(window, 'outerWidth', { get: () => w })
  }, c.page[0])
  // The styles (Vite serves them inside scripts, a build as files)
  await ctx.route(u => u.href.startsWith(game) && /\.(sass|scss|css|vue|html)|\/$|\/\?/.test(u.pathname + u.search), async (route) => {
    const r = await route.fetch()
    const body = (await r.text()).replace(/env\(\s*safe-area-inset-(top|right|bottom|left)\s*(,[^()]*)?\)/g, (_, side) => `${c.env[side]}px`)
    await route.fulfill({ response: r, body })
  })
  const p = await ctx.newPage()
  p.on('pageerror', e => console.log(`  ${name}: ${e.message.slice(0, 160)}`))
  await p.goto(`http://localhost:${host.address().port}/?case=${name}`)
  const f = await (await p.waitForSelector('#game')).contentFrame()
  await f.waitForSelector('.joy-home', { timeout: 90_000, state: 'attached' })
  // Past the arrival, in German (the owner's picture): the longest names
  await f.evaluate(async () => {
    const own = n => performance.getEntriesByType('resource').map(r => r.name).filter(u => u.includes(n)).pop()
    const app = document.querySelector('#app').__vue_app__
    await (await import(own('/src/i18n/index.ts'))).setI18nLocale(app._context.provides[app.__VUE_I18N_SYMBOL__], 'de')
  }).catch(e => console.log(`  ${name}: stays English (${e.message.slice(0, 120)})`))
  await f.waitForFunction(() => window.__trailer?.phase?.() === 'play' || window.__trailer?.phase?.() === 'mission', null, { timeout: 30_000 }).catch(() => {})
  await f.waitForSelector('.obj', { timeout: 30_000 })
  for (let i = 0; i < 12; i++) {
    const skip = await f.$('button:has-text("SKIP"), button:has-text("Überspringen"), .exit-skip')
    if (skip) await skip.click({ timeout: 800, force: true }).catch(() => {})
    await f.waitForTimeout(500)
  }
  await f.evaluate(() => { document.querySelector('.controls-intro .actions button')?.click() })
  await f.waitForTimeout(1500)
  const read = () => f.evaluate(() => {
    const probe = document.body.appendChild(Object.assign(document.createElement('i'), { style: 'position:fixed;left:var(--safe-left)' }))
    const safe = parseFloat(getComputedStyle(probe).left)
    probe.remove()
    const at = s => { const r = document.querySelector(s)?.getBoundingClientRect(); return r && r.width ? [Math.round(r.left), Math.round(innerWidth - r.right)] : null }
    return { inner: innerWidth, outer: outerWidth, safe, hostLeft: document.documentElement.style.getPropertyValue('--host-left'), bars: at('.bars'), goal: at('.obj'), top: at('.top-status'), spill: Math.round(Math.max(0, ...[...document.querySelectorAll('.obj-text')].map(e => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().right - e.closest('.obj').getBoundingClientRect().right }))) }
  })
  const now = await read()
  await p.screenshot({ path: join(out, `${name}-after.png`) })
  await f.evaluate(() => document.documentElement.style.setProperty('--host-left', '0px'))
  await f.waitForTimeout(300)
  const before = await read()
  await p.screenshot({ path: join(out, `${name}-before.png`) })
  const ok = now.safe === c.want && before.safe === 59 && now.spill === 0
  if (!ok) bad++
  console.log(`${ok ? '✓' : '✗'} ${name}: left inset ${before.safe} → ${now.safe} px (want ${c.want})`, JSON.stringify(now), JSON.stringify(before))
  await ctx.close()
}
const results = await Promise.allSettled(Object.entries(CASES).map(run))
for (const r of results) if (r.status === 'rejected') { bad++; console.log('✗', String(r.reason).slice(0, 400)) }
await browser.close()
host.close()
process.exit(bad ? 1 : 0)
