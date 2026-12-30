// node tools/perf-trace/gpu.mjs <out.json> name=#/?level=… [name=…]
// The graphics chip's time by kind of object (one timer round each run of
// draws of a kind, every second frame), the processor not slowed down.
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'
import { SPOTS } from './spots.mjs'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const [, , out, ...scenes] = process.argv
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--force_low_power_gpu', '--mute-audio'] })
setTimeout(async () => { console.log('DEADLINE'); await b.close().catch(() => {}); process.exit(1) }, 110000).unref()
const all = {}
for (const s of scenes) {
  const name = s.slice(0, s.indexOf('=')), hash = s.slice(s.indexOf('=') + 1)
  try {
    const ctx = await b.newContext({ viewport: { width: 800, height: 390 }, deviceScaleFactor: 2.8125, hasTouch: true, isMobile: true, locale: 'en-US', userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Mobile Safari/537.36' })
    const p = await ctx.newPage()
    await p.addInitScript(() => { Element.prototype.requestPointerLock = () => {}; const t = setInterval(() => { if (window.__pt && !window.__gpuOn) window.__pt.gpuEvery = 0 }, 1); void t })
    await p.addInitScript(SPOTS)
    await p.goto(`http://localhost:${process.env.PORT ?? 2096}/?device=weak&tier=bare${hash}`, { waitUntil: 'domcontentloaded' })
    await p.waitForFunction(() => window.__trailer?.phase?.() === 'play', null, { timeout: 40000, polling: 250 })
    all[name] = await p.evaluate(async (name) => {
      document.querySelector('.controls-intro .actions button')?.click()
      const T = window.__trailer; T.prepare?.()
      const m = T.m(); m.hitPlayer = () => 'miss'
      // Give the nameless objects the name of the field that holds them.
      const seen = new Set()
      const walk = (o, path, d) => { if (!o || typeof o !== 'object' || seen.has(o) || d > 3) return; seen.add(o); if (o.isObject3D) { if (!o.name) o.name = path; return } if (ArrayBuffer.isView(o)) return; for (const k of Object.keys(o).slice(0, 200)) { try { walk(o[k], /^\d+$/.test(k) ? path : path ? path + '.' + k : k, d + 1) } catch { /* a getter */ } } }
      for (const k of Object.keys(m)) if (!['scene', 'camera', 'vmScene', 'enemies', 'map', 'nav', 'level'].includes(k)) walk(m[k], k, 1)
      const boss = name === 'boss'
      const rooms = window.__spots(boss)
      if (name.endsWith('SkyLast')) m.level.sky.renderOrder = 10
      window.__gpuOn = true
      window.__pt.reset(); window.__pt.gpuEvery = 2
      const end = performance.now() + 7000; let k = -1
      while (performance.now() < end) { const t = performance.now() / 1000, at = Math.floor(t / 1.2) % rooms.length; if (at !== k) { k = at; T.tp(rooms[at][0], rooms[at][1]) } if (boss) T.face(m.boss.x, m.boss.z); else m.player.yaw = t * 2.6; if (boss) m.boss.hp = m.boss.maxHp; await new Promise(requestAnimationFrame) }
      const g = window.__pt.renderer().getContext()
      return { gpu: window.__pt.report().gpu, w: g.drawingBufferWidth, h: g.drawingBufferHeight, fps: window.__pt.frames.length / 7 }
    }, name)
    await p.screenshot({ path: out.replace('.json', `_${name}.png`) })
    const r = all[name], n = r.gpu['*'].frames
    const rows = Object.entries(r.gpu).filter(e => e[0] !== '*').map(([k, v]) => [k, v.ms / n, v.draws / n, v.tris / n]).sort((a, b) => b[1] - a[1])
    console.log(name, r.w + 'x' + r.h, r.fps.toFixed(0) + ' fps', 'GPU', rows.reduce((a, x) => a + x[1], 0).toFixed(2) + ' ms;', rows.slice(0, 11).map(x => `${x[0]} ${x[1].toFixed(2)}ms/${x[2].toFixed(1)}d/${x[3].toFixed(0)}t`).join(' | '))
    await ctx.close()
  } catch (e) { console.log(name, 'FAIL', String(e).slice(0, 200)) }
}
writeFileSync(out, JSON.stringify(all)); await b.close()
