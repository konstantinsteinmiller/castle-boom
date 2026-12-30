// node tools/perf-trace/audio.mjs — what the sound costs on its own thread (ms of processor a second of play).
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--force_low_power_gpu', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
setTimeout(async () => { console.log('DEADLINE'); await b.close().catch(() => {}); process.exit(1) }, 100000).unref()
const p = await (await b.newContext({ viewport: { width: 800, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })).newPage()
await p.addInitScript(() => {
  const n = window.__nodes = {}; const P = BaseAudioContext.prototype; window.__conv = []
  for (const k of Object.getOwnPropertyNames(P)) if (k.startsWith('create') && typeof P[k] === 'function') { const f = P[k]; P[k] = function (...a) { n[k] = (n[k] ?? 0) + 1; const v = f.apply(this, a); if (k === 'createConvolver') window.__conv.push(v); return v } }
  const si = window.setInterval
  window.setInterval = (f, ...a) => { const music = /currentTime\s*\+\s*0?\.15/.test(String(f)); return si(music ? () => { if (!window.__noMusic) f() } : f, ...a) }
})
await p.goto(`http://localhost:${process.env.PORT ?? 2096}/?device=weak&tier=bare#/?level=stage&sector=blaze&seed=0&plevel=30`, { waitUntil: 'domcontentloaded' })
await p.waitForFunction(() => window.__trailer?.phase?.() === 'play', null, { timeout: 45000, polling: 250 })
await p.mouse.click(400, 200)
await p.evaluate(() => { document.querySelector('.controls-intro .actions button')?.click(); window.__pt.gpuEvery = 0 })
await p.waitForTimeout(4000)
const measure = async (name, on) => {
  await p.evaluate(on); await p.waitForTimeout(3000)
  await p.evaluate(() => { for (const k in window.__nodes) window.__nodes[k] = 0 })
  await b.startTracing(p, { categories: ['webaudio', 'audio'] }); await p.waitForTimeout(4000)
  const ev = JSON.parse(await b.stopTracing()).traceEvents.filter(e => e.ph === 'X' && e.name === 'RealtimeAudioDestinationHandler::Render')
  const t = ev.reduce((a, e) => a + e.dur, 0) / 1000, cpu = ev.reduce((a, e) => a + (e.tdur ?? 0), 0) / 1000, d = ev.map(e => e.dur / 1000).sort((x, y) => x - y)
  console.log(name.padEnd(26), (t / 4).toFixed(1), 'ms/s', 'thread', (cpu / 4).toFixed(1), 'p99', d[Math.floor(d.length * .99)]?.toFixed(2), 'nodes/s', JSON.stringify(Object.fromEntries(Object.entries(await p.evaluate(() => window.__nodes)).filter(e => e[1]).map(([k, v]) => [k.slice(6), Math.round(v / 4)]))))
}
await measure('as shipped', () => {})
await measure('no reverb', () => { window.__cb = window.__conv.map(c => c.buffer); window.__conv.forEach(c => { c.buffer = null }) })
await measure('no reverb, no music', () => { window.__noMusic = true })
await measure('no music', () => { window.__conv.forEach((c, i) => { try { c.buffer = window.__cb[i] } catch { /* once only */ } }) })
console.log('convolvers', await p.evaluate(() => window.__conv.map(c => [c.numberOfInputs, c.buffer?.duration, c.buffer?.numberOfChannels])), await p.evaluate(() => 0))
await b.close()
