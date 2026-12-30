// node tools/perf-trace/stale.mjs "<hash>" [seconds] — what would be seen if "which rooms are visible" were worked
// out less often. The game's own bot plays; the real answer is taken at every picture and compared with one that is
// kept for a while. Prints per pause: the share of pictures with a room missing that should be there, and how often a minute.
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const [, , hash, sec = '40'] = process.argv
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--force_low_power_gpu', '--mute-audio'] })
setTimeout(async () => { console.log('DEADLINE'); await b.close().catch(() => {}); process.exit(1) }, (Number(sec) + 60) * 1000).unref()
const p = await (await b.newContext({ viewport: { width: 800, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })).newPage()
await p.addInitScript(() => { Element.prototype.requestPointerLock = () => {} })
await p.goto(`http://localhost:${process.env.PORT ?? 2096}/?device=weak&tier=bare${hash}`, { waitUntil: 'domcontentloaded' })
await p.waitForFunction(() => window.__trailer?.phase?.() === 'play', null, { timeout: 45000, polling: 250 })
await p.evaluate(async () => {
  document.querySelector('.controls-intro .actions button')?.click()
  await window.__pt.startBot()
  const m = window.__trailer.m(), real = m.updateRoomCulling
  const s = window.__stale = { n: 0, t0: m.time, x: m.player.x, walked: 0, by: {} }
  for (const k of [2.1, 1, 0.5, 0.25, 'moved']) s.by[k] = { at: -9, held: [], miss: 0, extra: 0, spells: 0, was: false, runs: 0, yaw: 9, x: 0, z: 0, doors: '' }
  m.updateRoomCulling = function () {
    real.call(this)
    const lv = m.level, now = lv.rooms.map((r, i) => (r.visible ? 2 : lv.shells?.[i]?.visible ? 1 : 0)), p = m.player, doors = m.doors.map(d => (d.open > 0.01 || d.opening ? 1 : 0)).join('')
    s.n++; s.walked += Math.min(1, Math.hypot(p.x - (s.px ?? p.x), p.z - (s.pz ?? p.z))); s.px = p.x; s.pz = p.z
    for (const [k, h] of Object.entries(s.by)) {
      // `moved`: worked out when he turned 3 degrees, walked 30 cm or a door opened.
      const due = k === 'moved' ? Math.abs(p.yaw - h.yaw) > 0.052 || Math.hypot(p.x - h.x, p.z - h.z) > 0.3 || doors !== h.doors : m.time - h.at >= Number(k)
      if (due) { h.at = m.time; h.held = now; h.yaw = p.yaw; h.x = p.x; h.z = p.z; h.doors = doors; h.runs++ }
      const miss = now.some((v, i) => v && !h.held[i])
      if (miss) { h.miss++; if (!h.was) h.spells++ }
      if (h.held.some((v, i) => v && !now[i])) h.extra++
      h.was = miss
    }
  }
})
await p.waitForTimeout(Number(sec) * 1000)
const r = await p.evaluate(() => ({ ...window.__stale, t: window.__trailer.m().time - window.__stale.t0 }))
console.log(hash, 'pictures', r.n, 'played', r.t.toFixed(0) + ' s', 'walked', r.walked.toFixed(0) + ' m')
for (const [k, h] of Object.entries(r.by)) console.log(String(k).padEnd(6), 'a room missing in', (100 * h.miss / r.n).toFixed(1) + ' % of the pictures,', (h.spells / r.t * 60).toFixed(1), 'times a minute; one too many in', (100 * h.extra / r.n).toFixed(1) + ' %; worked out in', (100 * h.runs / r.n).toFixed(0) + ' % of the pictures')
await b.close()
