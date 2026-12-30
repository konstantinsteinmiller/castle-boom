#!/usr/bin/env node
/**
 * The hero covers (promotion/hero/): Flux shooting at the viewer, three
 * scenes. The figures follow the game's OWN 3D models, never a description
 * alone: each is rendered from the dev-only composition view
 * (`__lab.thumbCut`, src/views/ModelLab.vue) and laid out per format as a plate.
 * The painter (the Art Desk's Gemini window) repaints that plate in full, with
 * a large model sheet (v3/model-ref.jpg) for the design and a finished cover
 * for the painting quality.
 *
 *   node tools/promotion/hero-covers.mjs cuts --url http://localhost:5173/   render the models (cut out)
 *   node tools/promotion/hero-covers.mjs plates                             lay the figures out per format
 *   node tools/promotion/paint-one.mjs <v4/*.txt> <v4/*.jpg> <plate-*.jpg> <v3/model-ref.jpg> <style.jpg> [boss-ref.jpg]   one at a time
 *   node tools/promotion/hero-covers.mjs finish [plasma-16x9 …]             upscale, cut, logo → promotion/hero/
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { LOGO_WIDTH, shapeOf, withCoverLogo } from './logoOverlay.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const require = createRequire(join(ROOT, 'package.json'))
const sharp = require('sharp')
export const DIR = join(ROOT, 'art-sheets', 'promotion', 'hero-model')
export const FORMATS = { '16x9': [1920, 1080], '2x3': [1280, 1920], '1x1': [1440, 1440] }

// ── The models ──────────────────────────────────────────────────────────────

const LUNGE = {
  chest: [0.42, 0.12, 0.2], head: [-0.28, -0.05, -0.2], shoulderR: [-1.5, 0, 0.36], elbowR: [-0.04, 0, 0], shoulderL: [0.1, 0, -2.35],
  elbowL: [-0.35, 0, 0], hipR: [-0.95, 0, 0.55], kneeR: [0.45, 0, 0], hipL: [0.45, 0, -0.95], kneeL: [1.5, 0, 0]
}
const HERO = { at: [0.35, 0.25, -2.4], yaw: -0.35, crouch: 0.1, charge: 0, glow: 0, turn: 4.56, key: 0.4, fired: 0 }
const hero = (name, cam, look, fov, pose = {}, z = -2.4) => ({ name, variant: 'tall', cut: { layer: 'hero', shot: { ...HERO, at: [0.35, 0.25, z], cam, look, fov, pose: { ...LUNGE, ...pose } }, hemi: 0.8, sun: 0.7 } })
const boss = (name, variant, b) => ({ name, variant, cut: { layer: 'boss', shot: { ...HERO, pose: LUNGE, cam: [0, 1.1, 0], look: [0, 1.2, -4], fov: 46, bosses: [b] }, hemi: 0.75, sun: 0.6 } })
const REST = Object.fromEntries(Object.keys(LUNGE).map((k) => [k, [0, 0, 0]]))
const turn = (name, yaw) => ({ name, variant: 'tall', cut: { layer: 'hero', shot: { ...HERO, at: [0, 0, -4], yaw, crouch: 0, cam: [0, 0.8, 0], look: [0, 0.78, -4], fov: 26, pose: { ...REST, shoulderR: [-0.35, 0, 0.35], shoulderL: [0, 0, -0.35] } }, hemi: 0.8, sun: 0.7 } })
const CUTS = [
  hero('plasma', [-0.38, 0.84, -1.7], [0.12, 1.05, -2.6], 124, {}, -2.32),
  hero('vex', [-0.42, 0.95, -1.7], [0.1, 1.08, -2.6], 124, { head: [-0.16, 0.14, -0.16], shoulderR: [-1.62, 0, 0.4] }, -2.32),
  hero('storm', [-0.36, 0.5, -1.58], [0.1, 1.12, -2.6], 122, { hips: [0.7, 0, -0.4], head: [-0.7, 0, 0.1], shoulderR: [-2.2, 0, 0.42], hipR: [0.1, 0, 0.25], kneeR: [1.0, 0, 0], hipL: [0.5, 0, -0.5], kneeL: [0.5, 0, 0] }, -2.4),
  boss('boss-vex', 'vex', { id: 'vexMk1', at: [0, 1.0, -4], yaw: -0.25, scale: 1, act: 'tele', k: 0.8 }),
  boss('boss-volt', 'volt', { id: 'voltMaster', at: [0, 0.1, -4], yaw: -0.4, scale: 1.6, act: 'attack', k: 0.6 }),
  turn('turn-front', 0), turn('turn-quarter', -0.65), turn('turn-side', -1.57), turn('turn-back', 3.14)
]

const cuts = async (url) => {
  const { chromium } = require('playwright-core')
  mkdirSync(join(DIR, 'cuts'), { recursive: true })
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist'] })
  const muzzle = {}
  try {
    await Promise.all([...new Set(CUTS.map((c) => c.variant))].map(async (v) => {
      const p = await (await b.newContext({ viewport: { width: 1000, height: 1000 }, deviceScaleFactor: 2.4 })).newPage()
      p.on('pageerror', (e) => console.log('page error:', e.message))
      await p.goto(`${url.replace(/\/$/, '')}/#/models?m=thumb&v=${v}`, { timeout: 60000 })
      if (!/Castle Boom/.test(await p.title())) throw new Error(`wrong app at ${url}`)
      await p.waitForFunction(() => window.__lab?.thumbReady === true, null, { timeout: 60000 })
      for (const c of CUTS.filter((x) => x.variant === v)) {
        // On black and on white: the difference is the exact alpha.
        const [k, w] = await p.evaluate((o) => [window.__lab.thumbCut({ ...o, bg: '#000000' }), window.__lab.thumbCut({ ...o, bg: '#ffffff' })], c.cut)
        const raw = (r) => sharp(Buffer.from(r.png.split(',')[1], 'base64')).removeAlpha().raw().toBuffer({ resolveWithObject: true })
        const [{ data: B, info }, { data: W }] = await Promise.all([raw(k), raw(w)])
        const n = info.width * info.height
        const o = Buffer.alloc(n * 4)
        let l = info.width; let t = info.height; let r = 0; let d = 0
        for (let i = 0; i < n; i++) {
          const a = 255 - Math.max(0, Math.min(255, (W[i * 3] - B[i * 3] + W[i * 3 + 1] - B[i * 3 + 1] + W[i * 3 + 2] - B[i * 3 + 2]) / 3))
          o[i * 4 + 3] = a
          for (let j = 0; j < 3; j++) o[i * 4 + j] = a ? Math.min(255, B[i * 3 + j] * 255 / a) : 0
          if (a > 20) { const x = i % info.width; const y = (i / info.width) | 0; l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); d = Math.max(d, y) }
        }
        if (l === 0 || t === 0 || r === info.width - 1 || d === info.height - 1) console.log(`! ${c.name} touches the edge of its render`)
        const box = { left: l, top: t, width: r - l + 1, height: d - t + 1 }
        await sharp(o, { raw: { width: info.width, height: info.height, channels: 4 } }).extract(box).png().toFile(join(DIR, 'cuts', `${c.name}.png`))
        muzzle[c.name] = [(k.muzzle[0] * info.width - l) / box.width, (k.muzzle[1] * info.height - t) / box.height]
        console.log(`cut ${c.name} ${box.width}x${box.height}`)
      }
    }))
  } finally { await b.close() }
  writeFileSync(join(DIR, 'cuts', 'muzzle.json'), JSON.stringify(muzzle, null, 2))
}

// ── The plates ──────────────────────────────────────────────────────────────
// [cut, centre x, centre y, width] as shares of the picture; `turn` in degrees. Back to front.

const SCENES = {
  plasma: { bg: ['#3a1f8f', '#0b0824'], fig: {
    '16x9': [['plasma', 0.5, 0.515, 0.37]], '2x3': [['plasma', 0.5, 0.55, 0.9]], '1x1': [['plasma', 0.5, 0.52, 0.655]] } },
  vex: { bg: ['#b3152a', '#26040c'], fig: {
    '16x9': [['boss-vex', 0.825, 0.29, 0.6], ['vex', 0.41, 0.72, 0.53]], '2x3': [['boss-vex', 0.52, 0.2, 1.12], ['vex', 0.5, 0.71, 1.06]], '1x1': [['boss-vex', 0.6, 0.21, 0.98], ['vex', 0.45, 0.83, 0.74]] } },
  storm: { bg: ['#1f63d8', '#071440'], fig: {
    '16x9': [['boss-volt', 0.87, 0.36, 0.2, 10], ['storm', 0.44, 0.52, 0.57]], '2x3': [['boss-volt', 0.8, 0.17, 0.32, 10], ['storm', 0.5, 0.6, 0.98]], '1x1': [['boss-volt', 0.86, 0.2, 0.24, 10], ['storm', 0.48, 0.55, 0.92]] } }
}

const place = async (name, W, H, [cx, cy, w, deg = 0]) => {
  let img = sharp(join(DIR, 'cuts', `${name}.png`)).resize({ width: Math.round(w * W), kernel: 'lanczos3' })
  if (deg) img = sharp(await img.png().toBuffer()).rotate(deg, { background: '#00000000' })
  const { data, info } = await img.png().toBuffer({ resolveWithObject: true })
  const left = Math.round(cx * W - info.width / 2); const top = Math.round(cy * H - info.height / 2)
  const x0 = Math.max(0, left); const y0 = Math.max(0, top)
  const box = { left: x0 - left, top: y0 - top, width: Math.min(W, left + info.width) - x0, height: Math.min(H, top + info.height) - y0 }
  return { input: await sharp(data).extract(box).png().toBuffer(), left: x0, top: y0 }
}

const plates = async () => {
  for (const [id, s] of Object.entries(SCENES)) for (const [f, [W, H]] of Object.entries(FORMATS)) {
    const bg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs><radialGradient id="g" cx=".55" cy=".45" r=".75"><stop offset="0" stop-color="${s.bg[0]}"/><stop offset="1" stop-color="${s.bg[1]}"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`)
    const layers = await Promise.all(s.fig[f].map(([n, ...at]) => place(n, W, H, at)))
    const img = sharp(bg).composite(layers)
    await sharp(await img.png().toBuffer()).png().toFile(join(DIR, `plate-${id}-${f}.png`))
    // What the painter gets: a JPEG, a PNG that size is refused or errors.
    await sharp(join(DIR, `plate-${id}-${f}.png`)).resize({ width: 1536, height: 1536, fit: 'inside' }).jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toFile(join(DIR, `plate-${id}-${f}.jpg`))
  }
  const t = ['turn-front', 'turn-quarter', 'turn-side', 'turn-back']
  const parts = await Promise.all(t.map(async (n, i) => ({ input: await sharp(join(DIR, 'cuts', `${n}.png`)).resize(480, 960, { fit: 'inside' }).png().toBuffer(), left: 20 + i * 500, top: 30 })))
  await sharp({ create: { width: 2020, height: 1020, channels: 3, background: '#5a6078' } }).composite(parts).jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toFile(join(DIR, 'model-sheet.jpg'))
}

// ── The finish ──────────────────────────────────────────────────────────────
// The painting ships as painted: a flat render laid back over it reads as a
// cut-out sticker. The model is kept by the references, and by looking at every return.

const OUTS = { '16x9': [[1920, 1080], [1360, 850], [800, 450], [512, 340], [400, 225]], '2x3': [[800, 1200]], '1x1': [[800, 800], [628, 628], [512, 512]] }
/** Formats only the chosen cover has: painted for these shapes, where the others trim their widest picture. */
const EXTRA = { powerswap: { '3x2': [1620, 1080], '4x3': [1440, 1080], '9x16': [1080, 1920] } }
const EXTRA_OUTS = { '3x2': [[1360, 850], [512, 340]], '4x3': [[512, 384]], '9x16': [[1080, 1920]], '16x9': [[1920, 1080], [800, 450], [400, 225]] }
/** The hero covers carry the logo at twice the shared size; Flux is laid out to leave it room. */
const LOGO_SCALE = 2
/** The bottom right is clear of every face: the plates and prompts keep it calm for the logo. */
/** Cover name → its file prefix in the ultra folder. */
const ULTRA = { knockout: 'ko', faceoff: 'fo', powerclash: 'pw', powerswap: 'ps' }
const logoCorner = (key) => key === 'clash-16x9' || key === 'powerclash-16x9' || key === 'powerswap-16x9' || key === 'powerswap-3x2' || (key.startsWith('faceoff') && key !== 'faceoff-2x3') ? ['bottom-centre'] : ['bottom-right']
/** The wide clash has a fighter in each bottom corner: its logo fits the gap between their boots. */
const logoScale = (key) => key === 'clash-16x9' ? LOGO_SCALE * 0.88 : key === 'powerswap-9x16' ? LOGO_SCALE * 0.78 : key === 'powerswap-3x2' ? LOGO_SCALE * 0.82 : LOGO_SCALE
const upscale = (src, dest) => {
  const exe = process.env.REALESRGAN ?? join(homedir(), 'tools', 'realesrgan', 'realesrgan-ncnn-vulkan.exe')
  const r = spawnSync(process.execPath, [join(homedir(), '.claude', 'skills', 'worker-budget', 'budget.mjs'), 'run', '--want', '2', '--', exe, '-i', src, '-o', dest, '-n', 'realesrgan-x4plus-anime', '-s', '4', '-j', '1:2:1'], { stdio: 'ignore' })
  if (r.status !== 0) throw new Error(`upscale of ${src} failed`)
}

const finish = async (key) => {
  const [id, f] = key.split('-')
  /** Each cover's newest paintings: the clash has its own folder, Vex the lowered arm, the rest the big shot. */
  const src = (end) => ULTRA[id] ? join(DIR, 'ultra', `${ULTRA[id]}-${f}${end}`) : id === 'clash' ? join(DIR, 'clash', `${f}${end}`) : join(DIR, 'v4', id === 'vex' ? 'low' : 'shot', `${key}${end}`)
  const [W, H] = EXTRA[id]?.[f] ?? FORMATS[f]
  const x4 = src('-x4.png')
  upscale(src('.jpg'), x4)
  const master = src('-final.png')
  await sharp(x4).resize(W, H, { fit: 'cover', kernel: 'lanczos3' }).png().toFile(master)
  const to = join(ROOT, 'promotion', 'hero', id)
  mkdirSync(to, { recursive: true })
  for (const [w, h] of (EXTRA[id] && EXTRA_OUTS[f]) ?? OUTS[f]) {
    const bare = await sharp(master).resize(w, h, { fit: 'cover', kernel: 'lanczos3' }).png().toBuffer()
    for (const [e, buf] of [['', bare], ['-logo', await withCoverLogo(bare, w, h, LOGO_WIDTH[shapeOf(w, h)] * logoScale(key), logoCorner(key))]]) {
      await sharp(buf).jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toFile(join(to, `${id}-${w}x${h}${e}.jpg`))
      await sharp(buf).webp({ quality: 92, smartSubsample: true }).toFile(join(to, `${id}-${w}x${h}${e}.webp`))
    }
  }
  console.log(`${key}: finished`)
}

const [cmd, ...rest] = process.argv.slice(2)
mkdirSync(DIR, { recursive: true })
if (cmd === 'cuts') await cuts(rest[rest.indexOf('--url') + 1])
else if (cmd === 'plates') await plates()
else if (cmd === 'finish') for (const k of rest.length ? rest : Object.keys(SCENES).flatMap((i) => Object.keys(FORMATS).map((f) => `${i}-${f}`))) await finish(k)
else console.log('usage: hero-covers.mjs cuts --url <dev server> | plates | finish [<cover>-<format> …]')
