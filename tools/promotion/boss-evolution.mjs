#!/usr/bin/env node
/**
 * The before/after film of the sculpted bosses (#234), and a split still of
 * each: every boss does one attack twice at once, as he was drawn in code and
 * as he is sculpted now, in the boss room of his own sector, frame-locked (the
 * boss lab run by hand, a random stream of its own for each). A line wipes
 * from the old one to the new one and stops halfway for a look.
 *
 *   node tools/promotion/boss-evolution.mjs http://localhost:2091/ [--only a,b] [--assemble]
 *
 * Out: preview-videos/boss-evolution.mp4, promotion/bosses/compare/*.jpg.
 * Needs a dev server; frames are kept in preview-videos/boss-evolution/.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import ffmpeg from 'ffmpeg-static'
import { chromium } from 'playwright-core'

const args = process.argv.slice(2)
const url = args.find(a => a.startsWith('http'))
const flag = n => args.includes(n)
const val = n => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined)
const root = fileURLToPath(new URL('../../', import.meta.url)).replaceAll('\\', '/')
const work = `${root}preview-videos/boss-evolution`
const stills = `${root}promotion/bosses/compare`
const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const [W, H, FPS] = [1920, 1080, 30]

/** boss, name, attack, cam: [yaw, height, distance, look-at height], secs, from: seconds of the attack before the first frame */
const M = { len: 3, cam: [0.42, 1.75, 5.1, 1.32] }
const S = { len: 1.9, cam: [0.5, 2, 6.4, 1.15], quick: true }
export const CAST = [
  { id: 'blazeMaster', name: 'Blaze Master', play: 'flameBurst', ...M },
  { id: 'frostMaster', name: 'Frost Master', play: 'iceVolley', ...M },
  { id: 'voltMaster', name: 'Volt Master', play: 'orbStorm', ...M },
  { id: 'galeMaster', name: 'Gale Master', play: 'featherFan', ...M },
  { id: 'magnetMaster', name: 'Magnet Master', play: 'magnetMissiles', ...M },
  { id: 'drillMaster', name: 'Drill Master', play: 'drillBombs', ...M },
  { id: 'tideMaster', name: 'Tide Master', play: 'bubbleVolley', ...M },
  { id: 'neonMaster', name: 'Neon Master', play: 'bladeBoomerang', ...M },
  { id: 'rotorMaster', name: 'Rotor Master', play: 'droneSwarm', ...M },
  { id: 'scrapper', name: 'Scrapyard Master', play: 'scrapToss', ...M },
  { id: 'steelHound', name: 'Steel Hound', play: 'breath', ...S },
  { id: 'icebreakerBrute', name: 'Icebreaker Brute', play: 'slam', ...S },
  { id: 'arcSpider', name: 'Arc Spider', play: 'web', ...S },
  { id: 'lodestoneGolem', name: 'Lodestone Golem', play: 'slam', ...S, cam: [0.5, 2.3, 7.8, 1.5] },
  { id: 'burrowWyrm', name: 'Burrow Wyrm', play: 'spit', ...S },
  { id: 'pufferMatriarch', name: 'Puffer Matriarch', play: 'jet', ...S },
  { id: 'glitchStalker', name: 'Glitch Stalker', play: 'grid', ...S },
  { id: 'sawGyro', name: 'Saw Gyro', play: 'whirl', ...S },
  { id: 'sentinelPrototype', name: 'Sentinel Prototype', play: 'seekers', ...S },
  { id: 'vexMk1', name: 'Dr. Vex', play: 'flameBurst', ...M, cam: [0.4, 2, 7.2, 0.9] },
  { id: 'grandMaster', name: 'Grand Master Bot', play: 'idle', ...M, len: 3.6, cam: [0.42, 2.6, 19, 4.7], open: true }
]

/** Where the line stands (0 = all new, 1 = all old) at `u` of the clip. */
const LINE = [[0, 1], [0.2, 1], [0.32, 0.5], [0.6, 0.5], [0.7, 0], [1, 0]]
/** The quick ones: one sweep, a short stop. */
const LINE_Q = [[0, 1], [0.12, 1], [0.28, 0.5], [0.58, 0.5], [0.7, 0], [1, 0]]

const font = readFileSync(`${root}node_modules/@fontsource/russo-one/files/russo-one-latin-400-normal.woff2`).toString('base64')

const film = async (browser, c, i) => {
  const dir = `${work}/${c.id}`
  mkdirSync(dir, { recursive: true })
  const page = await (await browser.newContext({ viewport: { width: W + 320, height: H } })).newPage()
  page.on('pageerror', e => console.log(c.id, 'page error', e.message.slice(0, 200)))
  await page.addInitScript(() => {
    // The dev server's reload must not cut a take short.
    const WS = window.WebSocket
    window.WebSocket = class extends EventTarget { constructor(u, q) { if (String(q).includes('vite')) { super(); this.readyState = 0; return } return new WS(u, q) } send() {} close() {} }
    const raf = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = f => (window.STOP ? 0 : raf(f))
  })
  await page.goto(`${url}#/boss-lab?boss=${c.id}&view=both&manual=1&play=${c.play}`, { timeout: 90_000 })
  if (!/Castle Boom/.test(await page.title())) throw new Error(`${url} is not Castle Boom`)
  await page.waitForFunction(() => window.__bosslab?.arenas().length === 2, null, { timeout: 90_000, polling: 200 })
  await page.evaluate(async ({ c, W, H, font, line }) => {
    const lab = window.__bosslab
    const { getRenderer } = await import('/src/game/engine/renderer.ts')
    const { THEMES } = await import('/src/game/world/themes.ts')
    const { generateMap, CELL } = await import('/src/game/world/levelGen.ts')
    const { buildLevel } = await import('/src/game/world/levelMesh.ts')
    const { buildCityscape } = await import('/src/game/world/cityscape.ts')
    const { SECTORS } = await import('/src/game/data/regions.ts')
    const { FIGURES, isFigure } = await import('/src/views/figureStage.ts')
    const { MASTER_COLOR } = await import('/src/game/data/signature.ts')
    const face = new FontFace('Russo', `url(data:font/woff2;base64,${font})`)
    document.fonts.add(await face.load())
    const sector = isFigure(c.id) ? FIGURES[c.id].theme : SECTORS.find(s => s.boss === c.id).id
    const theme = THEMES[sector]
    const arenas = [...lab.arenas()]
    const stats = lab.stats().map(s => s.body)
    window.STOP = true
    // The boss room of a sector map, its middle where the lab's boss stands.
    const map = generateMap({ seed: 11, rooms: 4, boss: true })
    const room = map.rooms.find(r => r.role === 'boss')
    const level = await buildLevel(map, theme)
    const city = await buildCityscape(map, theme, undefined, 'full', false, false)
    city.stream(Infinity)
    const set = new level.root.constructor()
    const ox = 60 - (room.x0 + room.w / 2) * CELL
    const oz = 60 - (room.z0 + room.h / 2) * CELL
    if (!c.open) set.add(level.root)
    set.add(level.sky, city.root)
    set.position.set(ox, 0, oz)
    for (const a of arenas) {
      for (const o of [...a.scene.children]) {
        const g = o.geometry
        // (the lab's own floor and Flux's mark on it)
        if (!g || (g.type !== 'CircleGeometry' && g.type !== 'RingGeometry')) continue
        if (g.type === 'RingGeometry' || !c.open) o.visible = false
      }
    }
    // A random stream for each, so both do the same thing: whose turn it is
    // shows by whose clock the lab moves.
    const seeds = [7, 7]
    let turn = 0
    Math.random = () => {
      seeds[turn] = (Math.imul(seeds[turn], 1664525) + 1013904223) >>> 0
      return seeds[turn] / 4294967296
    }
    arenas.forEach((a, k) => {
      let t = 0
      Object.defineProperty(a.host, 'time', { configurable: true, get: () => t, set: (v) => { turn = k; t = v } })
    })
    seeds[0] = seeds[1] = 7
    lab.choose(c.play)
    seeds[0] = seeds[1] = 7
    const r = getRenderer()
    r.setPixelRatio(1)
    r.setSize(W, H, false)
    const cam = lab.camera.clone()
    cam.fov = 38
    cam.far = 900
    cam.aspect = W / H
    cam.updateProjectionMatrix()
    const cv = document.createElement('canvas')
    cv.width = W
    cv.height = H
    const g = cv.getContext('2d')
    const color = MASTER_COLOR[c.id] ?? theme.accent
    const plate = (x, y, w, h, edge) => {
      g.beginPath()
      g.roundRect(x, y, w, h, 14)
      g.fillStyle = '#0a0e22'
      g.fill()
      g.lineWidth = 5
      g.strokeStyle = edge
      g.stroke()
    }
    const text = (s, x, y, size, fill, align) => {
      g.font = `${size}px Russo`
      g.textAlign = align
      g.textBaseline = 'middle'
      g.lineJoin = 'round'
      g.lineWidth = size * 0.2
      g.strokeStyle = '#0a0e22'
      g.strokeText(s, x, y)
      g.fillStyle = fill
      g.fillText(s, x, y)
    }
    const tag = (left, title, note, edge) => {
      g.font = '26px Russo'
      const w = Math.max(230, g.measureText(note).width + 56)
      const x = left ? 48 : W - 48 - w
      plate(x, H - 168, w, 120, edge)
      text(title, x + w / 2, H - 126, 50, edge, 'center')
      text(note, x + w / 2, H - 78, 26, '#fff6dc', 'center')
    }
    const at = (u) => {
      for (let i = 1; i < line.length; i++) {
        if (u > line[i][0]) continue
        const [a, b] = [line[i - 1], line[i]]
        const k = (u - a[0]) / Math.max(1e-6, b[0] - a[0])
        return a[1] + (b[1] - a[1]) * k * k * (3 - 2 * k)
      }
      return line.at(-1)[1]
    }
    const num = n => Math.round(n).toLocaleString('en-US')
    const eye = { x: 60, y: 0, z: 60 }
    window.shot = (f, n) => {
      if (f) lab.tick(2)
      lab.draw()
      const u = f / (n - 1)
      const p = arenas[1].e.root.position
      eye.x += (p.x - eye.x) * 0.14
      eye.y += (p.y * 0.8 - eye.y) * 0.14
      eye.z += (p.z - eye.z) * 0.14
      if (c.open) Object.assign(eye, { x: 60, y: 0, z: 60 })
      const [yaw, h, d, look] = c.cam
      const a = yaw - u * 0.22
      const dist = d * (1 - 0.07 * u)
      cam.position.set(eye.x + Math.sin(a) * dist, eye.y + h, eye.z + Math.cos(a) * dist)
      cam.lookAt(eye.x, eye.y + look, eye.z)
      cam.updateMatrixWorld()
      city.update(40 + f / 30, { x: cam.position.x - ox, y: cam.position.y, z: cam.position.z - oz })
      const x = Math.round(at(u) * W)
      r.setScissorTest(true)
      for (const [k, x0, x1] of [[0, 0, x], [1, x, W]]) {
        if (x1 <= x0) continue
        arenas[k].scene.add(set)
        arenas[k].host.fx.setScale(H, cam.fov)
        r.setViewport(0, 0, W, H)
        r.setScissor(x0, 0, x1 - x0, H)
        r.clear()
        r.render(arenas[k].scene, cam)
      }
      r.setScissorTest(false)
      g.drawImage(r.domElement, 0, 0)
      const side = (x0, x1, draw) => {
        if (x1 <= x0) return
        g.save()
        g.beginPath()
        g.rect(x0, 0, x1 - x0, H)
        g.clip()
        draw()
        g.restore()
      }
      side(0, x, () => tag(true, 'OLD', stats[0] > 100 ? `${num(stats[0])} triangles, built in code` : 'built in code', '#c3cdea'))
      side(x, W, () => tag(false, 'NEW', `${num(stats[1])} triangles, sculpted in Blender`, '#ffc940'))
      if (x > 0 && x < W) {
        g.fillStyle = '#0a0e22'
        g.fillRect(x - 7, 0, 14, H)
        g.fillStyle = '#fff6dc'
        g.fillRect(x - 3, 0, 6, H)
      }
      g.font = '52px Russo'
      const nw = g.measureText(c.name.toUpperCase()).width + 80
      plate(48, 40, nw, 88, color)
      text(c.name.toUpperCase(), 48 + nw / 2, 86, 52, '#fff6dc', 'center')
      return cv.toDataURL('image/jpeg', 0.95).slice(23)
    }
  }, { c, W, H, font, line: c.quick ? LINE_Q : LINE })
  const n = Math.round(c.len * FPS)
  for (let f = 0; f < n; f += 5) {
    const got = await page.evaluate(([f, n, e]) => { const o = []; for (let k = f; k < e; k++) o.push(window.shot(k, n)); return o }, [f, n, Math.min(n, f + 5)])
    got.forEach((b, k) => writeFileSync(`${dir}/${String(f + k).padStart(4, '0')}.jpg`, Buffer.from(b, 'base64')))
  }
  mkdirSync(stills, { recursive: true })
  const mid = String(Math.round(n * (c.still ?? 0.55))).padStart(4, '0')
  writeFileSync(`${stills}/${String(i + 1).padStart(2, '0')}-${c.id}.jpg`, readFileSync(`${dir}/${mid}.jpg`))
  await page.context().close()
  console.log(c.id, n, 'frames')
}

if (!flag('--assemble')) {
  if (!url) { console.error('give the dev server url'); process.exit(1) }
  const only = val('--only')?.split(',')
  const todo = CAST.map((c, i) => [c, i]).filter(([c]) => !only || only.includes(c.id))
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-angle=d3d11', '--mute-audio'] })
  try {
    await Promise.all([0, 1, 2].map(async () => {
      while (todo.length) {
        const [c, i] = todo.shift()
        try { await film(browser, c, i) } catch (e) { console.log(c.id, 'failed:', e.message.slice(0, 300)); process.exitCode = 1 }
      }
    }))
  } finally { await browser.close() }
}
if (flag('--assemble')) {
  // The sheet of all bosses closes the film.
  const sheet = `${root}promotion/bosses/bosses-old-vs-new.jpg`
  const list = CAST.filter(c => existsSync(`${work}/${c.id}/0000.jpg`))
  const END = 3.4
  const total = list.reduce((a, c) => a + Math.round(c.len * FPS) / FPS, 0) + END
  const inputs = list.flatMap(c => ['-framerate', String(FPS), '-i', `${work}/${c.id}/%04d.jpg`])
  const n = list.length
  const f = [
    ...list.map((_, k) => `[${k}:v]format=yuv420p,setsar=1,fps=${FPS}[v${k}]`),
    `[${n}:v]scale=${W}:-2:flags=lanczos,pad=${W}:${H}:0:(oh-ih)/2:0x0b1024,format=yuv420p,setsar=1,fps=${FPS},trim=duration=${END},fade=t=out:st=${END - 0.5}:d=0.5[end]`,
    `${list.map((_, k) => `[v${k}]`).join('')}[end]concat=n=${n + 1}:v=1:a=0[v]`,
    `[${n + 1}:a]atrim=0:${total},asetpts=PTS-STARTPTS,afade=t=out:st=${total - 1.6}:d=1.6,loudnorm=I=-14:TP=-1.5[a]`
  ].join(';')
  const out = `${root}preview-videos/boss-evolution.mp4`
  execFileSync(ffmpeg, ['-v', 'error', '-y', ...inputs, '-loop', '1', '-t', String(END), '-i', sheet, '-i', `${root}tools/cinematic-trailer/music-v2/trailer140.wav`,
    '-filter_complex', f, '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', out], { stdio: 'inherit' })
  console.log(out, `${total.toFixed(1)} s`)
}
