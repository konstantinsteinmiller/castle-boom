#!/usr/bin/env node
/**
 * One picture of every boss before and after: the sculpted ones on top, each
 * over the same boss as he was drawn in code. Same pose, camera and scale.
 *
 *   node scripts/render-boss-comparison.mjs http://localhost:2194/ [out.jpg]
 *
 * Needs a dev server with VITE_APP_HD_BOSSES=true.
 */
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import sharp from 'sharp'

const url = process.argv[2]
if (!url) {
  console.error('usage: node scripts/render-boss-comparison.mjs <dev server url> [out.jpg]')
  process.exit(1)
}
const out = process.argv[3] ?? fileURLToPath(new URL('../promotion/bosses/bosses-old-vs-new.jpg', import.meta.url))
const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
/** A boss's cell (px), and the wider one of Dr. Vex. */
const [W, H, WIDE] = [330, 560, 470]

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-angle=d3d11', '--mute-audio'] })
try {
  const width = W * 10 + WIDE
  const page = await browser.newPage({ viewport: { width, height: H * 2 + 200 } })
  await page.goto(url, { waitUntil: 'load' })
  if (!/Mega Droid/.test(await page.title())) throw new Error(`${url} is not Mega Droid`)
  const cells = await page.evaluate(async ([W, H, WIDE]) => {
    const T = await import('/node_modules/.vite/deps/three.js').catch(() => null) ?? await import('three')
    const M = await import('/src/game/models/bosses.ts')
    const { SECTORS } = await import('/src/game/data/regions.ts')
    const { MASTER_COLOR } = await import('/src/game/data/signature.ts')
    const ids = SECTORS.map(s => s.boss)
    await (await import('/src/game/models/hdBosses.ts')).loadHdBosses(ids)
    const r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
    r.setPixelRatio(2)
    const list = []
    for (const id of ids) {
      if (!M.isHdBoss(id)) throw new Error(`no sculpt for ${id}: is VITE_APP_HD_BOSSES=true?`)
      const w = id === 'vexMk1' ? WIDE : W
      r.setSize(w, H)
      const pair = [M.buildBossRig(id), M.drawnBossRig(id)]
      // One frame for both: what the two fill together, as they stand
      const box = new T.Box3()
      const v = new T.Vector3()
      for (const rig of pair) {
        M.poseBoss(rig, id, 0.4, 'idle', 0)
        rig.root.rotation.y = -0.38
        rig.root.updateMatrixWorld(true)
        rig.mesh.skeleton.update()
        const p = rig.mesh.geometry.attributes.position
        for (let i = 0; i < p.count; i += 3) box.expandByPoint(rig.mesh.getVertexPosition(i, v).applyMatrix4(rig.mesh.matrixWorld))
      }
      const size = box.getSize(new T.Vector3())
      // m a cell is high: the Masters all in one scale
      const tall = Math.max(2.45, size.y / 0.86, (size.x / 0.94) * (H / w))
      const fov = 16
      const dist = tall / 2 / Math.tan((fov * Math.PI) / 360)
      const mid = box.min.y - tall * 0.06 + tall / 2
      const cam = new T.PerspectiveCamera(fov, w / H, 0.1, 60)
      const x = (box.min.x + box.max.x) / 2
      cam.position.set(x, mid + dist * 0.07, dist)
      cam.lookAt(x, mid, 0)
      for (const [k, rig] of pair.entries()) {
        const scene = new T.Scene()
        const c = document.createElement('canvas')
        c.width = 8
        c.height = 512
        const g = c.getContext('2d')
        const grad = g.createLinearGradient(0, 0, 0, 512)
        const tint = new T.Color(MASTER_COLOR[id])
        const mix = (a) => `#${new T.Color('#0b1024').lerp(tint, a).getHexString()}`
        for (const [at, a] of [[0, 0.05], [0.55, 0.28], [0.9, 0.38], [1, 0.1]]) grad.addColorStop(at, mix(a))
        g.fillStyle = grad
        g.fillRect(0, 0, 8, 512)
        scene.background = new T.CanvasTexture(c)
        scene.background.colorSpace = T.SRGBColorSpace
        const sun = new T.DirectionalLight(0xfff4dc, 1.3)
        sun.position.set(-0.5, 1, 0.9)
        scene.add(new T.HemisphereLight(0xe6f3ff, 0x4a4f6a, 1.1), sun, rig.root)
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
        sh.scale.set(size.x * 1.05, size.x * 0.9, 1)
        sh.position.set(x, box.min.y - 0.01, 0)
        scene.add(sh)
        r.render(scene, cam)
        list.push({ id, w, k, src: r.domElement.toDataURL('image/png'), color: MASTER_COLOR[id] })
      }
    }
    return list
  }, [W, H, WIDE])

  const NAMES = { scrapper: 'Scrapyard Master', blazeMaster: 'Blaze Master', frostMaster: 'Frost Master', voltMaster: 'Volt Master', galeMaster: 'Gale Master', magnetMaster: 'Magnet Master', drillMaster: 'Drill Master', tideMaster: 'Tide Master', neonMaster: 'Neon Master', rotorMaster: 'Rotor Master', vexMk1: 'Dr. Vex' }
  const row = (k) => cells.filter(c => c.k === k).map(c => `<div class="c" style="width:${c.w}px"><img src="${c.src}"></div>`).join('')
  const names = cells.filter(c => !c.k).map(c => `<div class="n" style="width:${c.w}px;--c:${c.color}">${NAMES[c.id]}</div>`).join('')
  const font = readFileSync(new URL('../node_modules/@fontsource/russo-one/files/russo-one-latin-400-normal.woff2', import.meta.url)).toString('base64')
  // Its own page: the game's reloads whenever a source file is saved.
  const sheet = await browser.newPage({ viewport: { width, height: H * 2 + 200 } })
  await sheet.setContent(`<style>
      @font-face{font-family:Russo;src:url(data:font/woff2;base64,${font})}
      body{margin:0}
      #sheet{width:${width}px;background:#0b1024;font-family:Russo;color:#fff6dc;text-transform:uppercase}
      .r{display:flex}
      .c{position:relative}
      .c::after{content:'';position:absolute;inset:0 0 0 auto;width:3px;background:#0b1024}
      img{display:block;width:100%}
      .names{display:flex;height:76px;align-items:center}
      .n{font-size:27px;text-align:center;letter-spacing:.02em;border-bottom:5px solid var(--c);line-height:58px;box-sizing:border-box;white-space:nowrap}
      .tag{height:66px;display:flex;align-items:center;gap:22px;padding:0 28px;font-size:44px;letter-spacing:.06em}
      .tag::after{content:'';flex:1;height:5px;background:currentColor;opacity:.55}
      .new{color:#ffc940}.old{color:#c3cdea}
    </style><div id="sheet"><div class="tag new">New sculpted</div><div class="r">${row(0)}</div><div class="names">${names}</div><div class="r">${row(1)}</div><div class="tag old">Old</div></div>`)
  await sheet.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map(i => i.decode())]))
  const png = await sheet.locator('#sheet').screenshot()
  mkdirSync(dirname(out), { recursive: true })
  const i = await sharp(png).jpeg({ quality: 92, chromaSubsampling: '4:4:4', mozjpeg: true }).toFile(out)
  console.log(out, `${i.width}x${i.height}`, `${(i.size / 1024).toFixed(0)} KB`)
} finally {
  await browser.close()
}
