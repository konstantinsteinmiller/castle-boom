// node tools/perf-trace/fill.mjs <out.json> "<old flag>" "<new flag>" <pairs> <cpu slow-down> [most seconds]
// What building the rooms further on costs while the player plays. Standing in
// the tutorial's first room the game builds none (its drones count as a fight),
// so a plain run measures nothing here: this holds the building back for 5 s
// (the control), then lets it run without its waits until every room stands or
// the time is up, and compares the pictures of both stretches in the same page.
// Flags as in compare.mjs ('' = as shipped); port: PORT (2096).
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const [, , out, oldFlag = 'perf=bites-legacy', newFlag = '', pairs = '3', slow = '12', most = '45'] = process.argv
const FLAG = { old: oldFlag && '&' + oldFlag, new: newFlag && '&' + newFlag }
const load = () => { try { return Number(execFileSync('powershell', ['-NoProfile', '-Command', "$a=1..3|%{(Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter \"Name='_Total'\").PercentProcessorTime;Start-Sleep -Milliseconds 400};[int]($a|Measure-Object -Average).Average"], { encoding: 'utf8' })) } catch { return 0 } }
const one = async (which) => {
  for (let i = 0; i < 60 && load() >= 25; i++) await new Promise(r => setTimeout(r, 4000))
  const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--use-angle=d3d11', '--force_low_power_gpu', '--mute-audio'] })
  const guard = setTimeout(() => { void b.close().catch(() => {}) }, (Number(most) + 75) * 1000)
  try {
    const ctx = await b.newContext({ viewport: { width: 800, height: 390 }, deviceScaleFactor: 2.8125, hasTouch: true, isMobile: true, locale: 'en-US' })
    const p = await ctx.newPage()
    await p.addInitScript(() => { Element.prototype.requestPointerLock = () => {} })
    await p.goto(`http://localhost:${process.env.PORT ?? 2096}/?device=weak&tier=bare${FLAG[which]}#/?level=tutorial`)
    if (!(await p.title()).includes('Castle Boom')) throw new Error('not the game on this port')
    await p.waitForFunction(() => window.__trailer?.phase?.() === 'play' || document.querySelector('.controls-intro .actions button'), null, { timeout: 45000, polling: 250 })
    await p.evaluate(() => document.querySelector('.controls-intro .actions button')?.click())
    await p.waitForFunction(() => window.__trailer.phase() === 'play', null, { timeout: 30000, polling: 250 })
    const own = await p.evaluate(() => {
      window.__trailer.prepare?.()
      const m = window.__trailer.m()
      m.hitPlayer = () => 'miss'
      window.__hold = true
      let busy = false
      Object.defineProperty(m, 'backfillBusy', { configurable: true, get: () => busy || window.__hold, set: (v) => { busy = v } })
      Object.defineProperty(m, 'fightT', { configurable: true, get: () => 0, set: () => {} })
      Object.defineProperty(m, 'backfillGap', { configurable: true, get: () => -1, set: () => {} })
      Object.defineProperty(m, 'playT', { configurable: true, get: () => 99, set: () => {} })
      const f = (n) => { let x = 0; for (let i = 0; i < n; i++) x = Math.imul(x, 31) + i | 0; return x }
      for (let k = 0; k < 300; k++) f(2e4)
      const t = []
      for (let k = 0; k < 15; k++) { const a = performance.now(); f(4e6); t.push(performance.now() - a) }
      return t.sort((x, y) => x - y)[7]
    })
    const rate = Math.max(1, 45 / own * Number(slow) / 12)
    const cdp = await ctx.newCDPSession(p)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate })
    await p.waitForTimeout(2000)
    const r = await p.evaluate(async (most) => {
      const m = window.__trailer.m(), size = () => m.level.pending?.size ?? 0
      const run = (until) => new Promise((done) => { const d = []; let a = 0; const t0 = performance.now(); const f = (t) => { if (a) d.push(t - a); a = t; if (until(performance.now() - t0)) done({ d, s: (performance.now() - t0) / 1000 }); else requestAnimationFrame(f) }; requestAnimationFrame(f) })
      const at = size()
      const still = await run(ms => ms > 5000)
      const held = size()
      window.__hold = false
      const fill = await run(ms => ms > most * 1000 || !size())
      return { at, held, left: size(), still, fill }
    }, Number(most))
    const sum = ({ d, s }) => { const q = d.slice().sort((x, y) => x - y); return { s, n: d.length, frame: s * 1000 / d.length, mid: q[q.length >> 1], p95: q[Math.floor(q.length * 0.95)], longest: q.at(-1) } }
    return { which, own, rate, built: r.held - r.left, left: r.left, still: sum(r.still), fill: sum(r.fill), d: r.fill.d.map(Math.round) }
  } finally { clearTimeout(guard); await b.close().catch(() => {}) }
}
const rows = []
for (let k = 0; k < Number(pairs); k++) for (const w of k % 2 ? ['new', 'old'] : ['old', 'new']) {
  try {
    const r = await one(w); rows.push(r)
    const s = (o) => `frame ${o.frame.toFixed(0)} mid ${o.mid.toFixed(0)} p95 ${o.p95.toFixed(0)} longest ${o.longest.toFixed(0)}`
    console.log(w, `brake ${r.rate.toFixed(1)}x`, `built ${r.built}, left ${r.left}, ${r.fill.s.toFixed(1)} s`, '| idle', s(r.still), '| building', s(r.fill))
  } catch (e) { console.log('FAIL', w, String(e).slice(0, 300)) }
  writeFileSync(out, JSON.stringify(rows))
}
