#!/usr/bin/env node
/**
 * The neon cover in every size (promotion/neon/neon-*): Flux in front, the
 * sculpted Neon Master behind him (#3d-neon-8). Painted by Gemini out of the
 * cover as it was and a sheet of his newest model; the masters, prompts and the
 * sheet are in art-sheets/promotion/neon/v2/.
 *
 *   node tools/promotion/neon-covers.mjs [16x9 2x3 …]   upscale, cut, logo
 */
import { copyFileSync, existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import { LOGO_WIDTH, shapeOf, withCoverLogo } from './logoOverlay.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const sharp = createRequire(join(ROOT, 'package.json'))('sharp')
const DIR = join(ROOT, 'art-sheets', 'promotion', 'neon', 'v2')
const OUT = join(ROOT, 'promotion', 'neon')
const KIT = join(ROOT, 'promotion', 'press-kit', 'covers', 'neon')

/** Per painting: its sizes ([w, h, logo's scale]), and the logo's corner. */
const MASTERS = {
  '16x9': { corner: 'bottom-left', sizes: [[1920, 1080, 2], [800, 450, 2], [400, 225, 2], [1360, 850, 1.75], [512, 340, 1.75]] },
  '9x16': { corner: 'bottom-left', sizes: [[1080, 1920, 2]] },
  '2x3': { corner: 'bottom-left', sizes: [[800, 1200, 2]] },
  '1x1': { corner: 'bottom-left', sizes: [[800, 800, 2], [628, 628, 2], [512, 512, 2]] },
  '4x3': { corner: 'top-right', sizes: [[512, 384, 2]] }
}

const upscale = (src, dest) => {
  const exe = process.env.REALESRGAN ?? join(homedir(), 'tools', 'realesrgan', 'realesrgan-ncnn-vulkan.exe')
  const r = spawnSync(process.execPath, [join(homedir(), '.claude', 'skills', 'worker-budget', 'budget.mjs'), 'run', '--want', '2', '--', exe, '-i', src, '-o', dest, '-n', 'realesrgan-x4plus-anime', '-s', '4', '-j', '1:2:1'], { stdio: 'ignore' })
  if (r.status !== 0) throw new Error(`upscale of ${src} failed`)
}

const want = process.argv.slice(2)
for (const [f, { corner, sizes }] of Object.entries(MASTERS)) {
  if (want.length && !want.includes(f)) continue
  const src = join(DIR, `cover-${f}.jpg`)
  const x4 = join(DIR, `cover-${f}-x4.png`)
  upscale(src, x4)
  for (const [w, h, scale] of sizes) {
    const bare = await sharp(x4).resize(w, h, { fit: 'cover', kernel: 'lanczos3' }).png().toBuffer()
    for (const [end, buf] of [['', bare], ['-logo', await withCoverLogo(bare, w, h, LOGO_WIDTH[shapeOf(w, h)] * scale, [corner])]]) {
      const name = `neon-${w}x${h}${end}`
      await sharp(buf).jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toFile(join(OUT, `${name}.jpg`))
      await sharp(buf).webp({ quality: 92, smartSubsample: true }).toFile(join(OUT, `${name}.webp`))
      if (existsSync(KIT)) for (const e of ['jpg', 'webp']) copyFileSync(join(OUT, `${name}.${e}`), join(KIT, `${name}.${e}`))
    }
  }
  console.log(`${f}: ${sizes.map(([w, h]) => `${w}x${h}`).join(', ')}`)
}
