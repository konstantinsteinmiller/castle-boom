// The title for store covers: the name in two lines, large, without the emblem (a castle is on the cover already).
//
//   node tools/brand/cover-logo.mjs      writes tools/brand/cover-logo.png (transparent, 1400 px wide)
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const require = createRequire(join(ROOT, 'package.json'))
const { chromium } = require('playwright-core'), sharp = require('sharp')
const font = readFileSync(join(ROOT, 'src/assets/css/font/battlecross-bold.woff2')).toString('base64')
const INK = '#2a1a10'
/** One line three times: the thick dark edge with its drop, a thin light rim, the letters. */
const line = (text, y, size, fill, wide) => {
  const at = `x="500" font-size="${size}" textLength="${wide}" lengthAdjust="spacingAndGlyphs"`, k = size / 10
  return `<text ${at} y="${y + k * 0.75}" stroke="${INK}" stroke-width="${k * 2.5}" fill="${INK}">${text}</text><text ${at} y="${y}" stroke="${INK}" stroke-width="${k * 2.5}" fill="${INK}">${text}</text><text ${at} y="${y}" fill="url(#${fill})">${text}</text>`
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 720" width="1000" height="720"><defs><style>@font-face{font-family:B;font-weight:700;src:url(data:font/woff2;base64,${font})}text{font-family:B;font-weight:700;text-anchor:middle;paint-order:stroke;stroke-linejoin:round}</style>
  <linearGradient id="cream" x1="0" y1="0" x2="0" y2="1"><stop offset=".25" stop-color="#ffffff"/><stop offset=".9" stop-color="#ffe2a8"/></linearGradient>
  <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset=".15" stop-color="#fff0a0"/><stop offset=".5" stop-color="#ffc832"/><stop offset=".88" stop-color="#f0801a"/></linearGradient></defs>
  <g transform="rotate(-4 500 360)">${line('Castle', 300, 250, 'cream', 690)}${line('Boom', 590, 340, 'gold', 860)}</g></svg>`
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe' })
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 720 }, deviceScaleFactor: 2 })
  await page.setContent(`<style>body{margin:0}svg{display:block}</style>${svg}`)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(150)
  const png = await sharp(await page.screenshot({ omitBackground: true })).trim({ threshold: 1 }).resize(1400).png({ compressionLevel: 9 }).toBuffer({ resolveWithObject: true })
  await sharp(png.data).toFile(join(ROOT, 'tools/brand/cover-logo.png'))
  console.log(`cover-logo.png ${png.info.width}x${png.info.height}`)
} finally { await browser.close() }
