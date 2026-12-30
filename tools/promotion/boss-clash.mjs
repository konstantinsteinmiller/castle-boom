#!/usr/bin/env node
/**
 * A boss's clash cover, like blaze-clash: Flux and the Master meet in mid-air.
 * The plate is the game's OWN 3D models (rendered by the dev-only composition
 * view, `__lab.thumbCut` in src/views/ModelLab.vue); the painter paints the whole
 * picture over it, every shape kept. `finish` takes the painting as it is (owner,
 * 2026-12-23: the cover "needs to be painted"); with `--model` it lays the
 * renders back over it instead, the way of hero-covers.mjs.
 *
 *   node tools/promotion/boss-clash.mjs plate frost --url http://localhost:5173/
 *   node tools/promotion/paint-one.mjs <dir>/prompt-<v>.txt <dir>/painted-<v>.jpg <dir>/plate.jpg <dir>/model-sheet.jpg <dir>/ref-clash.jpg
 *   node tools/promotion/boss-clash.mjs finish frost <v> [--model]  → store-art/covers/1920x1080/<boss>-clash-<v>(-logo)
 *   (<dir> = art-sheets/promotion/<boss>-clash)
 */
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import { withCoverLogo } from './logoOverlay.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const require = createRequire(join(ROOT, 'package.json'))
const sharp = require('sharp')
const W = 1920
const H = 1080

const FLUX = {
  at: [0, 0, -4], yaw: 1.12, crouch: 0, charge: 0, glow: 0, turn: 4.56, key: 0.4, fired: 0, cam: [0, 0.75, 0.6], look: [0, 0.8, -4], fov: 34,
  pose: {
    hips: [0.62, 0, 0], chest: [0.12, 0.25, 0], head: [-0.6, -0.6, 0], shoulderR: [-2.12, 0, 0.16], elbowR: [-0.02, 0, 0], shoulderL: [0.6, 0, -0.9],
    elbowL: [-1.2, 0, 0], hipL: [0.45, 0, -0.2], kneeL: [0.75, 0, 0], hipR: [-0.75, 0, 0.2], kneeR: [1.35, 0, 0]
  }
}
/** Per boss: how he strikes; where both stand ([centre x, centre y, width] as shares of the picture) and where the blows meet. */
const CLASH = {
  frost: {
    id: 'frostMaster', yaw: -0.7, bg: ['#4a1f7a', '#0d0a26'],
    pose: {
      hips: [0.4, 0, 0.05], chest: [0.1, -0.2, 0], head: [-0.38, 0.25, 0], shoulderL: [-1.95, 0, -0.1], elbowL: [-0.05, 0, 0], shoulderR: [0.2, 0, 1.3],
      elbowR: [-0.5, 0, 0], hipL: [-0.75, 0, -0.2], kneeL: [1.15, 0, 0], hipR: [0.35, 0, 0.3], kneeR: [0.9, 0, 0]
    },
    flux: [0.265, 0.515, 0.35], boss: [0.7, 0.505, 0.455], hit: [0.44, 0.5]
  }
}

const [cmd, name, ...rest] = process.argv.slice(2)
const c = CLASH[name]
if (!c || !['plate', 'finish'].includes(cmd)) { console.log('usage: boss-clash.mjs plate <boss> --url <dev server> | finish <boss> <version>'); process.exit(1) }
const DIR = join(ROOT, 'art-sheets', 'promotion', `${name}-clash`)
mkdirSync(DIR, { recursive: true })

const FIGS = [['boss', c.boss], ['flux', c.flux]]
const place = async (n, [cx, cy, w]) => {
  const { data, info } = await sharp(join(DIR, `cut-${n}.png`)).resize({ width: Math.round(w * W), kernel: 'lanczos3' }).png().toBuffer({ resolveWithObject: true })
  const left = Math.round(cx * W - info.width / 2); const top = Math.round(cy * H - info.height / 2)
  if (left < 0 || top < 0 || left + info.width > W || top + info.height > H) console.log(`! ${n} runs out of the picture`, left, top, info.width, info.height)
  const x0 = Math.max(0, left); const y0 = Math.max(0, top)
  return { input: await sharp(data).extract({ left: x0 - left, top: y0 - top, width: Math.min(W, left + info.width) - x0, height: Math.min(H, top + info.height) - y0 }).png().toBuffer(), left: x0, top: y0 }
}

const plate = async (url) => {
  const { chromium } = require('playwright-core')
  const boss = (yaw, pose) => ({ id: c.id, at: [0, 0, -4], yaw, scale: 1, act: 'idle', k: 0, t: 0, pose })
  const rest0 = Object.fromEntries([...Object.keys(FLUX.pose)].map((k) => [k, [0, 0, 0]]))
  const still = { ...rest0, shoulderR: [-0.35, 0, 0.35], shoulderL: [0, 0, -0.35] }
  const shots = {
    flux: { layer: 'hero', shot: FLUX, hemi: 0.85, sun: 0.7 },
    boss: { layer: 'boss', shot: { ...FLUX, look: [0, 1.0, -4], cam: [0, 0.95, 0], fov: 46, bosses: [boss(c.yaw, c.pose)] }, hemi: 1.15, sun: 0.85 },
    'turn-flux': { layer: 'hero', shot: { ...FLUX, yaw: 0.5, pose: still }, hemi: 0.85, sun: 0.7 },
    'turn-front': { layer: 'boss', shot: { ...FLUX, look: [0, 1.0, -4], fov: 46, bosses: [boss(0, {})] }, hemi: 0.95, sun: 0.7 },
    'turn-side': { layer: 'boss', shot: { ...FLUX, look: [0, 1.0, -4], fov: 46, bosses: [boss(-0.9, {})] }, hemi: 0.95, sun: 0.7 }
  }
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist'] })
  try {
    const p = await (await b.newContext({ viewport: { width: 1000, height: 1000 }, deviceScaleFactor: 2 })).newPage()
    p.on('pageerror', (e) => console.log('page error:', e.message))
    await p.goto(`${url.replace(/\/$/, '')}/#/models?m=thumb&v=${name}&review=1`, { timeout: 60000 })
    if (!/Castle Boom/.test(await p.title())) throw new Error(`wrong app at ${url}`)
    await p.waitForFunction(() => window.__lab?.thumbReady === true, null, { timeout: 60000 })
    for (const [n, cut] of Object.entries(shots)) {
      // On black and on white: the difference is the exact alpha.
      const two = await p.evaluate((o) => [window.__lab.thumbCut({ ...o, bg: '#000000' }).png, window.__lab.thumbCut({ ...o, bg: '#ffffff' }).png], cut)
      const [{ data: B, info }, { data: Wh }] = await Promise.all(two.map((r) => sharp(Buffer.from(r.split(',')[1], 'base64')).removeAlpha().raw().toBuffer({ resolveWithObject: true })))
      const o = Buffer.alloc(info.width * info.height * 4)
      let l = info.width; let t = info.height; let r = 0; let d = 0
      for (let i = 0; i < info.width * info.height; i++) {
        const a = 255 - Math.max(0, Math.min(255, (Wh[i * 3] - B[i * 3] + Wh[i * 3 + 1] - B[i * 3 + 1] + Wh[i * 3 + 2] - B[i * 3 + 2]) / 3))
        o[i * 4 + 3] = a
        for (let j = 0; j < 3; j++) o[i * 4 + j] = a ? Math.min(255, B[i * 3 + j] * 255 / a) : 0
        if (a > 20) { const x = i % info.width; const y = (i / info.width) | 0; l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); d = Math.max(d, y) }
      }
      if (l === 0 || t === 0 || r === info.width - 1 || d === info.height - 1) console.log(`! ${n} touches the edge of its render`)
      await sharp(o, { raw: { width: info.width, height: info.height, channels: 4 } }).extract({ left: l, top: t, width: r - l + 1, height: d - t + 1 }).png().toFile(join(DIR, `cut-${n}.png`))
      console.log(`cut ${n} ${r - l + 1}x${d - t + 1}`)
    }
  } finally { await b.close() }
  const bg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs><radialGradient id="g" cx=".5" cy=".5" r=".75"><stop offset="0" stop-color="${c.bg[0]}"/><stop offset="1" stop-color="${c.bg[1]}"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`)
  await sharp(bg).composite(await Promise.all(FIGS.map(([n, at]) => place(n, at)))).png().toFile(join(DIR, 'plate.png'))
  await sharp(join(DIR, 'plate.png')).resize({ width: 1536 }).jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toFile(join(DIR, 'plate.jpg'))
  const parts = await Promise.all(['turn-flux', 'turn-front', 'turn-side'].map(async (n, i) => ({ input: await sharp(join(DIR, `cut-${n}.png`)).resize(620, 960, { fit: 'inside' }).png().toBuffer(), left: 20 + i * 650, top: 30 })))
  await sharp({ create: { width: 1970, height: 1020, channels: 3, background: '#5a6078' } }).composite(parts).jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toFile(join(DIR, 'model-sheet.jpg'))
}

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const save = async (master, v) => {
  const to = join(ROOT, 'store-art', 'covers', `${W}x${H}`)
  for (const [e, buf] of [['', master], ['-logo', await withCoverLogo(master, W, H, 0.15, ['top-right'])]]) {
    await sharp(buf).jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toFile(join(to, `${name}-clash-${v}${e}.jpg`))
  }
}
const finish = async (v) => {
  const x4 = join(DIR, `painted-${v}-x4.png`)
  const exe = process.env.REALESRGAN ?? join(homedir(), 'tools', 'realesrgan', 'realesrgan-ncnn-vulkan.exe')
  const up = spawnSync(process.execPath, [join(homedir(), '.claude', 'skills', 'worker-budget', 'budget.mjs'), 'run', '--want', '2', '--', exe, '-i', join(DIR, `painted-${v}.jpg`), '-o', x4, '-n', 'realesrgan-x4plus-anime', '-s', '4', '-j', '1:2:1'], { stdio: 'ignore' })
  if (up.status !== 0) throw new Error('upscale failed')
  if (!rest.includes('--model')) return save(await sharp(x4).resize(W, H, { fit: 'fill', kernel: 'lanczos3' }).png().toBuffer(), v)
  const layers = await Promise.all(FIGS.map(([n, at]) => place(n, at)))
  const cover = await sharp(await sharp({ create: { width: W, height: H, channels: 4, background: '#00000000' } }).composite(layers).png().toBuffer()).extractChannel(3).raw().toBuffer()
  // Lay the painting onto the model: the shift that fits the figures best
  const sw = 480; const sh = 270
  const small = (img) => sharp(img).resize(sw, sh, { fit: 'fill' }).greyscale().raw().toBuffer()
  const [sp, sq] = await Promise.all([small(join(DIR, 'plate.png')), small(x4)])
  const sc = await sharp(cover, { raw: { width: W, height: H, channels: 1 } }).resize(sw, sh, { fit: 'fill' }).extractChannel(0).raw().toBuffer()
  let best = { e: Infinity }
  for (let dy = -8; dy <= 8; dy++) for (let dx = -8; dx <= 8; dx++) {
    let e = 0; let n = 0
    for (let y = 8; y < sh - 8; y += 2) for (let x = 8; x < sw - 8; x += 2) {
      if (sc[y * sw + x] < 200) continue
      e += Math.min(60, Math.abs(sp[y * sw + x] - sq[(y + dy) * sw + x + dx])); n++
    }
    if (e / n < best.e) best = { e: e / n, dx, dy }
  }
  const big = await sharp(x4).resize(W, H, { fit: 'fill', kernel: 'lanczos3' }).extend({ top: 60, bottom: 60, left: 60, right: 60, extendWith: 'copy' }).png().toBuffer()
  const P = await sharp(big).extract({ left: 60 + best.dx * 4, top: 60 + best.dy * 4, width: W, height: H }).removeAlpha().raw().toBuffer()
  const M = await sharp(join(DIR, 'plate.png')).removeAlpha().raw().toBuffer()
  const n = W * H
  // Painted energy crossing a figure stays: far brighter than the render, near the impact only
  const fx = Buffer.alloc(n)
  const hot = Buffer.alloc(n * 3)
  for (let i = 0; i < n; i++) {
    const x = (i % W) / W; const y = ((i / W) | 0) / H
    const near = 1 - sm(0.13, 0.2, Math.hypot(x - c.hit[0], (y - c.hit[1]) * 0.56))
    const lift = Math.max(P[i * 3] - M[i * 3], P[i * 3 + 1] - M[i * 3 + 1], P[i * 3 + 2] - M[i * 3 + 2])
    fx[i] = Math.round(255 * near * sm(45, 100, lift))
  }
  const one = { raw: { width: W, height: H, channels: 1 } }
  const fxS = await sharp(await sharp(fx, one).median(5).toColourspace('b-w').raw().toBuffer(), one).blur(2.2).extractChannel(0).raw().toBuffer()
  for (let i = 0; i < n; i++) {
    const x = (i % W) / W; const y = ((i / W) | 0) / H
    const w = (1 - sm(0.1, 0.18, Math.hypot(x - c.hit[0], (y - c.hit[1]) * 0.56))) * sm(130, 225, Math.max(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])) * (cover[i] > 128 ? fxS[i] / 255 : 1)
    for (let j = 0; j < 3; j++) hot[i * 3 + j] = P[i * 3 + j] * w
  }
  const three = { raw: { width: W, height: H, channels: 3 } }
  const glow = await sharp(await sharp(await sharp(hot, three).resize(W / 6, H / 6, { fit: 'fill' }).png().toBuffer()).blur(W * 0.011).png().toBuffer()).resize(W, H, { fit: 'fill' }).removeAlpha().raw().toBuffer()
  const O = Buffer.alloc(n * 3)
  for (let i = 0; i < n; i++) {
    const a = cover[i] / 255; const k = fxS[i] / 255
    const hi = Math.max(M[i * 3], M[i * 3 + 1], M[i * 3 + 2]); const lo = Math.min(M[i * 3], M[i * 3 + 1], M[i * 3 + 2])
    const lift = 0.14 * (1 - sm(0.08, 0.25, hi ? (hi - lo) / hi : 0))
    for (let j = 0; j < 3; j++) {
      const m = M[i * 3 + j] / 255
      const lit = Math.min(1, m * (1 + lift * sm(0.35, 0.8, m)))
      const g = Math.min(1, glow[i * 3 + j] / 255 * 1.5) * (0.25 + 0.75 * lit)
      const p = P[i * 3 + j]
      O[i * 3 + j] = p + (255 * (1 - (1 - lit) * (1 - g)) * (1 - k) + p * k - p) * a
    }
  }
  await save(await sharp(O, three).png().toBuffer(), v)
  console.log(`${name}-clash-${v}: painting off the models by ${best.dx * 4},${best.dy * 4} px (fit ${best.e.toFixed(1)})`)
}

if (cmd === 'plate') await plate(rest[rest.indexOf('--url') + 1])
else await finish(rest[0] ?? 'a')
