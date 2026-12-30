// node tools/perf-trace/compare.mjs <out> "<hash>" <tour|boss|bot|stand> <pairs> <cpu slow-down> [seconds]
// Two trace builds against each other, in turns (old, new, new, old, …), each run
// in a browser of its own with the same script and the same dice. OLD and NEW are
// the two servers' ports (serve.mjs in the folder that holds the dist-trace).
// Before each run it waits for a quiet PC, and times a fixed calculation: the brake
// is set so that the modelled phone needs PHONE ms for it, whatever speed the PC
// happens to run at (its clock fell from 5 to 1.5 GHz between two sessions, and a
// fixed 12x then modelled a phone three times slower). `slow-down` scales that:
// 12 is the very weak phone of the report, 4 the faster one. Prints and writes per build: frames a
// second, the main thread's own time a frame and by kind, logic steps a frame,
// how fast the game's clock ran against the real one, long frames.
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { SPOTS } from './spots.mjs'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const [, , out, hash, how, pairs = '2', slow = '12', sec = '14'] = process.argv
// The same build twice, told apart by a flag: QOLD='perf=bites-legacy' OLD=2096.
const FLAG = { old: process.env.QOLD ? '&' + process.env.QOLD : '', new: process.env.QNEW ? '&' + process.env.QNEW : '' }
const PORT = { old: process.env.OLD ?? 2097, new: process.env.NEW ?? 2096 }
/** What the very weak phone needs for the calculation (ms). */
const PHONE = Number(process.env.PHONE ?? 45)
const load = () => { try { return Number(execFileSync('powershell', ['-NoProfile', '-Command', "$a=1..3|%{(Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter \"Name='_Total'\").PercentProcessorTime;Start-Sleep -Milliseconds 500};[int]($a|Measure-Object -Average).Average"], { encoding: 'utf8' })) } catch { return -1 } }
const quiet = async () => { let l = 0; for (let i = 0; i < Number(process.env.WAIT ?? 200); i++) { l = load(); if (l < 25 && load() < 25) break; if (i === 3) console.log(`waiting for a quiet PC (load ${l} %)`); await new Promise(r => setTimeout(r, 12000)) } return l }

const one = async (which) => {
  const busy = await quiet()
  const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--force_low_power_gpu', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
  const guard = setTimeout(() => { void b.close().catch(() => {}) }, (Number(sec) + 100) * 1000)
  try {
    const ctx = await b.newContext({ viewport: { width: 800, height: 390 }, deviceScaleFactor: 2.8125, hasTouch: true, isMobile: true, locale: 'en-US', userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Mobile Safari/537.36' })
    const p = await ctx.newPage()
    p.on('crash', () => console.log('CRASH', which))
    p.on('pageerror', e => console.log('ERR', which, e.message.slice(0, 200)))
    await p.addInitScript(() => {
      Element.prototype.requestPointerLock = () => {}
      let a = 7
      Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
    })
    await p.addInitScript(SPOTS)
    await p.goto(`http://localhost:${PORT[which]}/?device=weak&tier=bare${FLAG[which]}${hash}`, { waitUntil: 'commit' })
    await p.waitForLoadState('domcontentloaded')
    if (!(await p.title()).includes('Castle Boom')) throw new Error('not the game on this port')
    await p.waitForFunction(() => window.__trailer?.phase?.() === 'play' || document.querySelector('.controls-intro .actions button'), null, { timeout: 45000, polling: 250 })
    await p.evaluate(() => document.querySelector('.controls-intro .actions button')?.click())
    // A tap: the sound may start, as it does for a player.
    await p.touchscreen.tap(400, 60)
    await p.evaluate(async (how) => {
      if (how === 'bot') return window.__pt.startBot()
      const T = window.__trailer
      T.prepare?.()
      const m = T.m()
      // `stand`: he stays where he starts and looks round, while the rooms ahead are built.
      if (how === 'stand') { m.hitPlayer = () => 'miss'; const t0 = performance.now(); const turn = () => { m.player.yaw = Math.sin((performance.now() - t0) / 1500) * 0.7; setTimeout(turn, 50) }; turn(); return }
      m.hitPlayer = () => 'miss'
      // Freeze-frames end at once: the world stands still in them, each run a
      // different while, and such frames cost next to nothing.
      if (m.freeze.shot) m.freeze.shot = { ...m.freeze.shot, dur: 0.01 }
      const start = m.freeze.start.bind(m.freeze)
      m.freeze.start = (shot) => start({ ...shot, dur: 0.01 })
      const spots = window.__spots(how === 'boss')
      let k = -1
      const t0 = performance.now()
      const go = () => {
        const t = (performance.now() - t0) / 1000
        const at = how === 'boss' ? 0 : Math.floor(t / 4) % spots.length
        if (at !== k && spots.length) { k = at; T.tp(spots[at][0], spots[at][1]) }
        m.player.yaw = how === 'boss' ? Math.atan2(-(m.boss.x - m.player.x), -(m.boss.z - m.player.z)) : t * 0.8
        m.input.moveX = Math.sin(t * 1.3) * 0.7
        m.input.fireHeld = t % 0.8 < 0.4
        m.input.firePressed ||= t % 0.8 < 0.05
        if (how === 'boss' && m.boss) m.boss.hp = Math.max(m.boss.hp, m.boss.maxHp * 0.6)
        setTimeout(go, 50)
      }
      go()
    }, how)
    const cdp = await ctx.newCDPSession(p)
    await p.waitForFunction(() => window.__trailer.phase() === 'play', null, { timeout: 30000, polling: 250 })
    await cdp.send('Performance.setTimeDomain', { timeDomain: 'threadTicks' }).catch(() => {})
    await cdp.send('Performance.enable', { timeDomain: 'threadTicks' })
    const speed = () => p.evaluate(async () => {
      const f = (n) => { let x = 0; for (let i = 0; i < n; i++) x = Math.imul(x, 31) + i | 0; return x }
      for (let k = 0; k < 300; k++) f(2e4)
      const t = []
      for (let k = 0; k < 15; k++) { const a = performance.now(); f(4e6); t.push(performance.now() - a); if (k % 3 === 2) await new Promise(r => setTimeout(r, 20)) }
      return t.sort((x, y) => x - y)[7]
    })
    const own = await speed()
    const rate = Math.max(1, PHONE / own * Number(slow) / 12)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate })
    await p.waitForTimeout(2500)
    const met = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value]))
    await p.evaluate(() => { window.__pt.gpuEvery = 0; window.__pt.reset(); window.__clock0 = [window.__trailer.m().time, performance.now()] })
    const pend = () => p.evaluate(() => window.__trailer.m().level.pending?.size ?? 0)
    const pend0 = await pend()
    const a = await met()
    await p.waitForTimeout(Number(sec) * 1000)
    const z = await met()
    const pend1 = await pend()
    const braked = await speed()
    const r = await p.evaluate(() => { const r = window.__pt.report(); r.clock = (window.__trailer.m().time - window.__clock0[0]) / ((performance.now() - window.__clock0[1]) / 1000); return r })
    const n = r.frames.length, dts = r.frames.map(f => f.dt).sort((x, y) => x - y)
    // (The logic: every call of the mode's update, however many steps it stands for)
    const span = (re) => r.spans.filter(s => re.test(s.name)).reduce((q, s) => ({ ms: q.ms + s.ms, n: q.n + s.n }), { ms: 0, n: 0 })
    if (!existsSync(out + '.names.json')) writeFileSync(out + '.names.json', JSON.stringify(r.spans.map(s => [s.name, +(s.ms / n).toFixed(2), +(s.n / n).toFixed(2)]).sort((x, y) => y[1] - x[1])))
    const ms = (k) => (z[k] - a[k]) * 1000 / n
    return {
      which, busy, own, rate, braked, n, fps: n / r.seconds, frame: r.seconds * 1000 / n, p95: dts[Math.floor(n * 0.95)], longest: dts.at(-1), over250: dts.filter(d => d > 250).length / r.seconds * 60,
      cpu: ms('TaskDuration'), script: ms('ScriptDuration'), layout: ms('LayoutDuration') + ms('RecalcStyleDuration'), layouts: (z.LayoutCount - a.LayoutCount) / n,
      pend0, pend1, over100: dts.filter(d => d > 100).length / r.seconds * 60, block: r.slow.reduce((q, f) => q + f.block, 0) / r.seconds,
      build: r.slow.flatMap(f => f.scripts).filter(c => /slicer|mission|levelMesh|level|backfill/i.test(c.who + c.src)).map(c => c.ms).sort((x, y) => y - x).slice(0, 5),
      clock: r.clock, draws: r.frames.reduce((q, f) => q + f.draws, 0) / n, tris: r.frames.reduce((q, f) => q + f.tris, 0) / n,
      logic: span(/ > mode\.update$/).ms / n, logicCalls: span(/ > mode\.update$/).n / n, render: span(/ > mode\.render$/).ms / n,
      spans: r.spans.map(s => [s.name, s.ms / n, s.n / n])
    }
  } finally { clearTimeout(guard); await b.close().catch(() => {}) }
}
const rows = existsSync(out + '.cmp.json') && process.env.ADD ? JSON.parse(readFileSync(out + '.cmp.json', 'utf8')) : []
for (let k = 0; k < Number(pairs); k++) for (const w of k % 2 ? ['new', 'old'] : ['old', 'new']) {
  try { const r = await one(w); rows.push(r); console.log(w, `load ${r.busy}`, `pc ${r.own.toFixed(1)} ms, brake ${r.rate.toFixed(1)}x → ${r.braked.toFixed(0)} ms`, `fps ${r.fps.toFixed(1)}`, `cpu ${r.cpu.toFixed(1)}`, `logic ${r.logic.toFixed(1)}`, `layout ${r.layout.toFixed(1)}`, `clock ${r.clock.toFixed(2)}`) } catch (e) { console.log('FAIL', w, String(e).slice(0, 300)) }
  writeFileSync(out + '.cmp.json', JSON.stringify(rows))
}
if (!rows.some(r => r.which === 'old') || !rows.some(r => r.which === 'new')) process.exit(1)
const mean = (w, k) => { const v = rows.filter(r => r.which === w).map(r => r[k]); return v.reduce((x, y) => x + y, 0) / v.length }
const sd = (w, k) => { const v = rows.filter(r => r.which === w).map(r => r[k]), m = mean(w, k); return Math.sqrt(v.reduce((x, y) => x + (y - m) ** 2, 0) / Math.max(1, v.length - 1)) }
console.log(out.split(/[\\/]/).pop(), `${slow}x`)
for (const k of ['fps', 'frame', 'p95', 'cpu', 'script', 'layout', 'layouts', 'logic', 'logicCalls', 'render', 'clock', 'draws', 'tris', 'over250', 'over100', 'longest', 'block', 'pend0', 'pend1']) console.log(k.padEnd(10), mean('old', k).toFixed(2).padStart(9), '±', sd('old', k).toFixed(2), ' → ', mean('new', k).toFixed(2).padStart(9), '±', sd('new', k).toFixed(2), `(${(100 * (mean('new', k) / mean('old', k) - 1)).toFixed(0)} %)`)
