// node tools/perf-trace/ab.mjs <out> "<hash>" <tour|boss|stand|tutorial> <variant,variant,…> [rounds] [cpu slow-down]
// Switches one cost off and on again, in turns of 1.5 s within ONE run (other
// jobs on the machine then hit both sides alike). With BENCH=1 it plays frames
// of a 10 fps phone (3 logic steps and a picture) back to back instead: steadier,
// for the game's own code only. Prints what each saves:
// the main thread's own processor time a frame, and the time between frames.
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'
import { SPOTS } from './spots.mjs'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const [, , out, hash, how, list, rounds = '4', slow = '4'] = process.argv
const names = list.split(',')
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--force_low_power_gpu', '--mute-audio'] })
setTimeout(async () => { console.log('DEADLINE'); await b.close().catch(() => {}); process.exit(1) }, +(process.env.LIMIT ?? 110) * 1000).unref()
const VARIANTS = () => {
  const m = window.m, T = window.__trailer
  // Work that need not run in every step of the game logic, once a picture instead (its time added up).
  let fresh = true
  const real = m.render
  m.render = function (...a) { fresh = true; return real.apply(this, a) }
  const up = m.update
  m.update = function (dt, first) { if (first) fresh = true; const r = up.call(this, dt, first); fresh = false; return r }
  const perPicture = (o, k, dtAt) => {
    if (!o?.[k]) return () => {}
    const f = o[k]; let owed = 0
    o[k] = function (...a) { if (!fresh) { if (dtAt >= 0) owed += a[dtAt]; return } if (dtAt >= 0) { a[dtAt] += owed; owed = 0 } return f.apply(this, a) }
    return () => { delete o[k]; if (o[k] !== f) o[k] = f }
  }
  const many = (fs) => { const un = fs.map(([o, k, at]) => perPicture(o, k, at)); return () => un.forEach(u => u()) }
  const css = (t) => { const s = document.createElement('style'); s.textContent = t; document.head.append(s); return () => s.remove() }
  const noop = (o, k) => { const own = Object.hasOwn(o, k), f = o[k]; o[k] = () => {}; return () => { if (own) o[k] = f; else delete o[k] } }
  const r = window.__pt.renderer()
  window.V = {
    // Things that show or decide only at the picture: one go a picture is the same game.
    once: () => many([[m, 'updateRoomCulling', -1], [m, 'updateTargeting', 0], [m, 'updateCoach', -1], [m, 'updateTrail', 0], [m, 'updateDoorPrompt', 0], [m, 'tickAtlas', 0], [m, 'stepBackfill', 0], [m, 'stepTraining', 1], [m, 'stepTeases', -1], [m, 'stepCraneSupply', 0], [m, 'arenaDressing', 0], [m, 'applyStageLight', 0], [m.foresight, 'step', 1], [m.fx, 'update', 0], [m.life, 'update', 0], [m.walk, 'update', -1], [m.objects, 'update', 0], [m.lessons, 'update', 0], [m.markers, 'update', 0], ...(m.roomCranes ?? []).map(c => [c, 'update', 0])]),
    // Upper bounds: what is there to win at most.
    nomusic: () => { window.__noMusic = true; return () => { window.__noMusic = false } },
    nologic: () => { const f = m.update; m.update = () => {}; return () => { m.update = f } },
    nodraw: () => noop(r, 'render'),
    nohud: () => css('.hud-layer { display: none !important }'),
    nooverlay: () => css('.hud-layer, .pf-backdrop, .input-surface { display: none !important }'),
    nohudwrite: () => noop(m, 'writeHud'),
    noenemies: () => { const e = m.enemies; m.enemies = e.filter(x => x.boss); return () => { m.enemies = e } },
    noclimb: () => (m.climb ? noop(m.climb, 'update') : () => {}),
    nocrimson: () => (m.crimson ? noop(m.crimson, 'update') : () => {}),
    // An element's size read from memory for half a second instead of asking the page to lay itself out.
    sizes: () => {
      const un = []
      for (const k of ['offsetWidth', 'offsetHeight']) {
        const d = Object.getOwnPropertyDescriptor(HTMLElement.prototype, k), kept = new WeakMap()
        Object.defineProperty(HTMLElement.prototype, k, { configurable: true, get() { const c = kept.get(this), t = performance.now(); if (c && t - c[1] < 500) return c[0]; const v = d.get.call(this); kept.set(this, [v, t]); return v } })
        un.push(() => Object.defineProperty(HTMLElement.prototype, k, d))
      }
      return () => un.forEach(u => u())
    },
    noculling: () => noop(m, 'updateRoomCulling'),
    // Everything see-through but the shots and the marks on the floor.
    noglass: () => { const h = []; m.scene.traverseVisible(o => { if (o.isMesh && o.material?.transparent) h.push(o) }); h.forEach(o => { o.visible = false }); return () => h.forEach(o => { o.visible = true }) },
    noarm: () => { const v = m.vmScene.visible; m.vmScene.visible = false; return () => { m.vmScene.visible = v } },
    all: () => { const un = ['once', 'stillhud', 'nomusic', 'noclimb', 'sizes', 'skyshell'].map(k => window.V[k]()); return () => un.reverse().forEach(u => u()) },
    // The HUD's own CSS animations stopped where they stand.
    stillhud: () => css('.hud-layer *, .hud-layer *::before, .hud-layer *::after { animation-play-state: paused !important; transition: none !important }'),
    // No touch hints (the pointing hand and its rings) at all.
    nohints: () => css('.hud-layer .hint, .hud-layer .glyph, .hud-layer .glyph-box { display: none !important }'),
    // The HUD on a layer of its own that cannot reach the rest of the page.
    contain: () => css('.hud-layer { contain: strict }'),
    // A sky level's rooms past the next door as plain shells, as every other level has them.
    skyshell: () => { const t = m.map.terrain, c = t?.clouds; if (!c) return () => {}; t.clouds = undefined; return () => { t.clouds = c } },
    half: () => { let odd = false; const f = m.update; let owed = 0; m.update = (dt, first) => { owed += dt; odd = !odd; if (odd && !first) return; const d = owed; owed = 0; f.call(m, Math.min(d, 1 / 15), first) }; return () => { m.update = f } },
    none: () => () => {}
  }
}
try {
  const ctx = await b.newContext({ viewport: { width: 800, height: 390 }, deviceScaleFactor: 2.8125, hasTouch: true, isMobile: true, locale: 'en-US', userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Mobile Safari/537.36' })
  const p = await ctx.newPage()
  p.on('pageerror', e => console.log('ERR', e.message.slice(0, 200)))
  await p.addInitScript(() => {
    Element.prototype.requestPointerLock = () => {}
    const si = window.setInterval
    window.setInterval = (f, ...a) => { const music = /currentTime\s*\+\s*0?\.15/.test(String(f)); if (music) window.__music = true; return si(music ? () => { if (!window.__noMusic) f() } : f, ...a) }
  })
  await p.addInitScript(SPOTS)
  await p.goto(`http://localhost:${process.env.PORT ?? 2096}/?device=weak&tier=bare${hash}`, { waitUntil: 'domcontentloaded' })
  await p.waitForFunction(() => window.__trailer?.phase?.() === 'play', null, { timeout: 45000, polling: 250 })
  await p.evaluate((how) => {
    document.querySelector('.controls-intro .actions button')?.click()
    const T = window.__trailer; T.prepare?.()
    const m = window.m = T.m(); m.hitPlayer = () => 'miss'
    window.__pt.gpuEvery = 0
    const spots = window.__spots(how === 'boss'), at = spots[Math.min(1, spots.length - 1)]
    if (how !== 'tutorial') T.tp(at[0], at[1])
    const go = () => { const t = performance.now() / 1000; if (how === 'boss' && m.boss) { m.boss.hp = Math.max(m.boss.hp, m.boss.maxHp * 0.6); T.face(m.boss.x, m.boss.z) } else m.player.yaw = t * 1.05; m.input.moveX = Math.sin(t * 2.1) * 0.7; for (const e of m.enemies) if (e.hp > 0 && !e.boss) e.hp = e.maxHp; setTimeout(go, 50) }
    go()
  }, how)
  await p.evaluate(VARIANTS)
  const cdp = await ctx.newCDPSession(p)
  await cdp.send('Performance.setTimeDomain', { timeDomain: 'threadTicks' }).catch(() => {})
  await cdp.send('Performance.enable', { timeDomain: 'threadTicks' })
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(slow) })
  await p.waitForTimeout(3000)
  const met = async () => { const o = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value])); return { cpu: o.TaskDuration, script: o.ScriptDuration, layout: o.LayoutDuration + o.RecalcStyleDuration } }
  const block = async (v) => {
    await p.evaluate((v) => { window.off = window.V[v]() }, v)
    await p.waitForTimeout(150)
    await p.evaluate(() => window.__pt.reset()); const a = await met()
    await p.waitForTimeout(+(process.env.BLOCK ?? 1350))
    const z = await met(); const f = await p.evaluate(() => { const f = window.__pt.frames; const r = { n: f.length, ms: f.length ? (f.at(-1).t - f[0].t) / Math.max(1, f.length - 1) : 0, js: f.reduce((a, x) => a + x.js, 0) / Math.max(1, f.length) }; window.off(); return r })
    return { cpu: (z.cpu - a.cpu) * 1000 / Math.max(1, f.n), ms: f.ms, js: f.js }
  }
  const bench = async (v) => {
    const t = await p.evaluate(async (v) => {
      const off = window.V[v](), m = window.m, t = []
      for (let i = 0; i < 44; i++) {
        const a = performance.now()
        for (let s = 0; s < 3; s++) m.update(1 / 30, s === 0)
        m.render(0.5, 0.1)
        if (i >= 4) t.push(performance.now() - a)
        if (i % 4 === 3) await new Promise(r => setTimeout(r))
      }
      off(); t.sort((a, b) => a - b); return t.slice(4, -8).reduce((a, b) => a + b, 0) / (t.length - 12)
    }, v)
    return { cpu: t, ms: t, js: t }
  }
  if (process.env.BENCH) { await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); await p.evaluate(() => { const g = window.__game?.app; g?.setWanted?.(false) }) }
  const res = Object.fromEntries(names.map(n => [n, []]))
  const run = process.env.BENCH ? bench : block
  let base = await run('none')
  for (let k = 0; k < Number(rounds); k++) for (const n of k % 2 ? [...names].reverse() : names) {
    const v = await run(n); const next = await run('none')
    res[n].push({ cpu0: (base.cpu + next.cpu) / 2, cpu: v.cpu, ms0: (base.ms + next.ms) / 2, ms: v.ms }); base = next
  }
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length
  const table = names.map(n => {
    const d = res[n], s = d.map(x => x.cpu0 - x.cpu), sd = Math.sqrt(mean(s.map(x => (x - mean(s)) ** 2)) / Math.max(1, s.length - 1))
    return { variant: n, cpu0: mean(d.map(x => x.cpu0)), cpu: mean(d.map(x => x.cpu)), se: sd, ms0: mean(d.map(x => x.ms0)), ms: mean(d.map(x => x.ms)), better: s.filter(x => x > 0).length + '/' + s.length }
  })
  await p.screenshot({ path: out + '.png' })
  writeFileSync(out + '.ab.json', JSON.stringify(table))
  console.log(out.split(/[\\/]/).pop(), 'music timer', await p.evaluate(() => !!window.__music))
  for (const t of table) console.log(t.variant.padEnd(10), 'cpu', t.cpu0.toFixed(2), '→', t.cpu.toFixed(2), `(${(100 * (t.cpu / t.cpu0 - 1)).toFixed(0)} % ±${(100 * t.se / t.cpu0).toFixed(0)}, ${t.better})`, 'frame', t.ms0.toFixed(0), '→', t.ms.toFixed(0), `(${(1000 / t.ms0).toFixed(1)} → ${(1000 / t.ms).toFixed(1)} fps)`)
} catch (e) { console.log('FAIL', out, String(e).slice(0, 400)) } finally { await b.close() }
