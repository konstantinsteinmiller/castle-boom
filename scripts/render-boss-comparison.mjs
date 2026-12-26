#!/usr/bin/env node
/**
 * Before and after, one sheet each for the bosses, the mini-bosses and the
 * ordinary machines: the sculpted ones on top, each over the same one as it was
 * drawn in code. Same pose, camera, scale and backdrop.
 *
 *   node scripts/render-boss-comparison.mjs http://localhost:2194/ [--only bosses,minibosses,enemies]
 *
 * Out: promotion/bosses/<sheet>-old-vs-new.jpg.
 * Needs a dev server with VITE_APP_HD_BOSSES=true.
 */
import { mkdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import sharp from 'sharp'

const args = process.argv.slice(2)
const url = args.find(a => a.startsWith('http'))
if (!url) {
  console.error('usage: node scripts/render-boss-comparison.mjs <dev server url> [--only bosses,minibosses,enemies]')
  process.exit(1)
}
const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null
const dir = fileURLToPath(new URL('../promotion/bosses/', import.meta.url))
const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'

/**
 * h: a cell's height (px); tall: how many metres that shows at least. One of
 * the cast: w (px); boss: whose colour stands behind it; yaw: how far it is
 * turned; lab: posed by the boss lab (the others here); fit: its share of the cell.
 */
const SHEETS = {
  bosses: {
    h: 560, tall: 2.45, cast: [
      ...[['scrapper', 'Scrapyard Master'], ['blazeMaster', 'Blaze Master'], ['frostMaster', 'Frost Master'], ['voltMaster', 'Volt Master'], ['galeMaster', 'Gale Master'], ['magnetMaster', 'Magnet Master'], ['drillMaster', 'Drill Master'], ['tideMaster', 'Tide Master'], ['neonMaster', 'Neon Master'], ['rotorMaster', 'Rotor Master']]
        .map(([id, name]) => ({ id, name, boss: id, w: 330 })),
      { id: 'vexMk1', name: 'Dr. Vex', boss: 'vexMk1', w: 470 },
      { id: 'grandMaster', name: 'Grand Master Bot', boss: 'neonMaster', w: 470, lab: true, yaw: -0.3 }
    ]
  },
  minibosses: {
    h: 470, tall: 0, cast: [
      ['steelHound', 'Steel Hound', 'blazeMaster', -0.75], ['icebreakerBrute', 'Icebreaker Brute', 'frostMaster'], ['arcSpider', 'Arc Spider', 'voltMaster'],
      ['lodestoneGolem', 'Lodestone Golem', 'magnetMaster'], ['burrowWyrm', 'Burrow Wyrm', 'drillMaster', -0.75], ['pufferMatriarch', 'Puffer Matriarch', 'tideMaster'],
      ['glitchStalker', 'Glitch Stalker', 'neonMaster'], ['sawGyro', 'Saw Gyro', 'rotorMaster'], ['sentinelPrototype', 'Sentinel Prototype', 'vexMk1']
    ].map(([id, name, boss, yaw]) => ({ id, name, boss, yaw, w: 440, lab: true }))
  },
  enemies: {
    h: 660, tall: 0, cast: [
      { id: 'bulwark', name: 'Bulwark Droid', boss: 'voltMaster', w: 620, lab: true },
      { id: 'warden', name: 'Warden', boss: 'vexMk1', w: 620, lab: true },
      { id: 'stalker', name: 'Glow Stalker', boss: 'neonMaster', w: 620, lab: true }
      // (Not the Shade: in his black he looks the same in both)
    ]
  }
}

/** In the page: renders the pair, new and old, in one frame. */
const setUp = () => {
  window.shootPair = async (pair, { w, h, tall: least, boss, yaw = -0.38 }) => {
    const T = await import('/node_modules/.vite/deps/three.js')
    const { MASTER_COLOR } = await import('/src/game/data/signature.ts')
    const r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
    r.setPixelRatio(2)
    r.setSize(w, h)
    // One frame for both: what the two fill together, as they stand
    const box = new T.Box3()
    const v = new T.Vector3()
    for (const root of pair) {
      root.removeFromParent()
      root.position.set(0, 0, 0)
      root.rotation.set(0, yaw, 0)
      root.visible = true
      root.updateMatrixWorld(true)
      root.traverseVisible((o) => {
        const p = o.isMesh && o.geometry.attributes.position
        if (!p) return
        o.skeleton?.update()
        for (let i = 0; i < p.count; i += 3) box.expandByPoint(o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld))
      })
    }
    const size = box.getSize(new T.Vector3())
    const tall = Math.max(least, size.y / 0.86, (size.x / 0.94) * (h / w))
    const fov = 16
    const dist = tall / 2 / Math.tan((fov * Math.PI) / 360) + size.z / 2 * (least ? 0 : 1)
    const mid = box.min.y - tall * 0.06 + tall / 2
    const cam = new T.PerspectiveCamera(fov, w / h, 0.1, 400)
    const x = (box.min.x + box.max.x) / 2
    const z = least ? 0 : (box.min.z + box.max.z) / 2
    cam.position.set(x, mid + dist * 0.07, z + dist)
    cam.lookAt(x, mid, z)
    const tint = new T.Color(MASTER_COLOR[boss])
    const out = pair.map((root) => {
      const scene = new T.Scene()
      const c = document.createElement('canvas')
      c.width = 8
      c.height = 512
      const g = c.getContext('2d')
      const grad = g.createLinearGradient(0, 0, 0, 512)
      const mix = a => `#${new T.Color('#0b1024').lerp(tint, a).getHexString()}`
      for (const [at, a] of [[0, 0.05], [0.55, 0.28], [0.9, 0.38], [1, 0.1]]) grad.addColorStop(at, mix(a))
      g.fillStyle = grad
      g.fillRect(0, 0, 8, 512)
      scene.background = new T.CanvasTexture(c)
      scene.background.colorSpace = T.SRGBColorSpace
      const sun = new T.DirectionalLight(0xfff4dc, 1.3)
      sun.position.set(-0.5, 1, 0.9)
      scene.add(new T.HemisphereLight(0xe6f3ff, 0x4a4f6a, 1.1), sun, root)
      // A soft shadow under him
      const s = document.createElement('canvas')
      s.width = s.height = 128
      const q = s.getContext('2d')
      const rad = q.createRadialGradient(64, 64, 4, 64, 64, 62)
      rad.addColorStop(0, 'rgba(4,6,16,.75)')
      rad.addColorStop(1, 'rgba(4,6,16,0)')
      q.fillStyle = rad
      q.fillRect(0, 0, 128, 128)
      const sh = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: new T.CanvasTexture(s), transparent: true, depthWrite: false }))
      sh.rotation.x = -Math.PI / 2
      sh.scale.set(size.x * 1.05, Math.max(size.x * 0.9, least ? 0 : size.z), 1)
      sh.position.set(x, box.min.y - 0.01, z)
      scene.add(sh)
      r.render(scene, cam)
      return r.domElement.toDataURL('image/png')
    })
    r.dispose()
    r.forceContextLoss()
    return { out, color: MASTER_COLOR[boss] }
  }
}

const open = async (browser, path) => {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage()
  page.on('pageerror', e => console.log(path, 'page error', e.message.slice(0, 200)))
  await page.addInitScript(() => {
    // The dev server's reload must not cut a take short.
    const WS = window.WebSocket
    window.WebSocket = class extends EventTarget { constructor(u, q) { if (String(q).includes('vite')) { super(); this.readyState = 0; return } return new WS(u, q) } send() {} close() {} }
    const raf = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = f => (window.STOP ? 0 : raf(f))
  })
  await page.addInitScript(setUp)
  await page.goto(url + path, { timeout: 90_000, waitUntil: 'load' })
  if (!/Mega Droid/.test(await page.title())) throw new Error(`${url} is not Mega Droid`)
  return page
}

/** As it stands in the boss lab, run by the game's own code. */
const labPair = async (browser, c, sheet) => {
  const page = await open(browser, `#/boss-lab?boss=${c.id}&view=both&manual=1&play=idle`)
  try {
    await page.waitForFunction(() => window.__bosslab?.arenas().length === 2, null, { timeout: 90_000, polling: 200 })
    return await page.evaluate(async (o) => {
      const lab = window.__bosslab
      window.STOP = true
      lab.choose('idle')
      lab.tick(50)
      lab.draw()
      const names = lab.arenas().map(a => a.name)
      const at = names.findIndex(n => /new/i.test(n))
      if (at < 0) throw new Error(`which is new? ${names}`)
      // (The giant hangs in a group of the lab's, out on its floor)
      const count = (q) => { let k = 0; q.traverseVisible((m) => { if (m.isMesh) k += m.geometry.attributes.position.count }); return k }
      const most = list => [...list].filter(q => !q.isMesh && !q.isLight).sort((p, q) => count(q) - count(p))[0]
      const roots = lab.arenas().map((a) => {
        if (o.id !== 'grandMaster') return a.e.root
        const group = most(a.scene.children)
        const p = most(group.children).position
        const hold = new group.constructor()
        group.position.set(-p.x, 0, -p.z)
        hold.add(group)
        return hold
      })
      return window.shootPair([roots[at], roots[1 - at]], o)
    }, { ...c, ...sheet, cast: undefined })
  } finally { await page.context().close() }
}

/** A Core Master or Dr. Vex, posed here. */
const herePair = (page, c, sheet) => page.evaluate(async (o) => {
  const H = await import('/src/game/models/hdBosses.ts')
  const M = await import('/src/game/models/bosses.ts')
  await H.loadHdBosses([o.id])
  if (!M.isHdBoss(o.id)) throw new Error(`no sculpt for ${o.id}: is VITE_APP_HD_BOSSES=true?`)
  const rigs = [M.buildBossRig(o.id), M.drawnBossRig(o.id)]
  for (const rig of rigs) M.poseBoss(rig, o.id, 0.4, 'idle', 0)
  return window.shootPair(rigs.map(q => q.root), o)
}, { ...c, ...sheet, cast: undefined })

const font = readFileSync(new URL('../node_modules/@fontsource/russo-one/files/russo-one-latin-400-normal.woff2', import.meta.url)).toString('base64')
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-angle=d3d11', '--mute-audio'] })
try {
  const home = await open(browser, '')
  for (const [key, sheet] of Object.entries(SHEETS)) {
    if (only && !only.includes(key)) continue
    // Three lab pages at a time beside the one the others share
    const cells = []
    const lab = sheet.cast.filter(c => c.lab)
    const take = async (c, pair) => { cells[sheet.cast.indexOf(c)] = { ...c, ...await pair } }
    await Promise.all([
      ...[0, 1, 2].map(async () => { for (let c; (c = lab.shift());) await take(c, labPair(browser, c, sheet)) }),
      (async () => { for (const c of sheet.cast) if (!c.lab) await take(c, herePair(home, c, sheet)) })()
    ])
    const width = cells.reduce((n, c) => n + c.w, 0)
    const row = k => cells.map(c => `<div class="c" style="width:${c.w}px"><img src="${c.out[k]}"></div>`).join('')
    const names = cells.map(c => `<div class="n" style="width:${c.w}px;--c:${c.color}">${c.name}</div>`).join('')
    const page = await browser.newPage({ viewport: { width, height: sheet.h * 2 + 220 } })
    await page.setContent(`<style>
      @font-face{font-family:Russo;src:url(data:font/woff2;base64,${font})}
      body{margin:0}
      #sheet{width:${width}px;background:#0b1024;font-family:Russo;color:#fff6dc;text-transform:uppercase}
      .r{display:flex}
      .c{position:relative}
      .c::after{content:'';position:absolute;inset:0 0 0 auto;width:3px;background:#0b1024}
      img{display:block;width:100%}
      .names{display:flex;height:76px;align-items:center}
      .n{font-size:${key === 'bosses' ? 27 : 32}px;text-align:center;letter-spacing:.02em;border-bottom:5px solid var(--c);line-height:58px;box-sizing:border-box;white-space:nowrap}
      .tag{height:66px;display:flex;align-items:center;gap:22px;padding:0 28px;font-size:44px;letter-spacing:.06em}
      .tag::after{content:'';flex:1;height:5px;background:currentColor;opacity:.55}
      .new{color:#ffc940}.old{color:#c3cdea}
    </style><div id="sheet"><div class="tag new">New sculpted</div><div class="r">${row(0)}</div><div class="names">${names}</div><div class="r">${row(1)}</div><div class="tag old">Old</div></div>`)
    await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map(i => i.decode())]))
    const png = await page.locator('#sheet').screenshot()
    await page.close()
    mkdirSync(dir, { recursive: true })
    const out = `${dir}${key}-old-vs-new.jpg`
    const i = await sharp(png).jpeg({ quality: 92, chromaSubsampling: '4:4:4', mozjpeg: true }).toFile(out)
    console.log(out, `${i.width}x${i.height}`, `${(i.size / 1024).toFixed(0)} KB`)
  }
} finally {
  await browser.close()
}
