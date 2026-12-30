// The Castle Boom lockup and app icons: the painted emblem (a castle struck by a cannonball over an enamel plaque,
// tools/art-desk/ui-kit.mjs `emblem`, cut by tools/ui-kit/cut.py) with the name in the game's own font, put together by a headless
// Chrome of its own.
//
//   node tools/brand/logo.mjs
//
// Writes public/images/logo/castle-boom-*, public/icons/* and public/favicon.ico.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const require = createRequire(join(ROOT, 'package.json'))
const { chromium } = require('playwright-core')
const sharp = require('sharp')
const font = readFileSync(join(ROOT, 'src/assets/css/font/battlecross-bold.woff2')).toString('base64')

const INK = '#2a1a10'
const emblem = `data:image/webp;base64,${readFileSync(join(ROOT, 'tools/brand/emblem.webp')).toString('base64')}`
/** The emblem's own size, and the middle of its blue plaque (tools/ui-kit/cut.py prints the size). */
const { width: EW, height: EH } = await sharp(join(ROOT, 'tools/brand/emblem.webp')).metadata()
const PLAQUE = { x: EW * 0.5, y: EH * 0.793 }
/** The castle alone ends where the plaque begins. */
const FOOT = EH * 0.612

const defs = `<defs><style>@font-face{font-family:B;font-weight:700;src:url(data:font/woff2;base64,${font})}text{font-family:B;font-weight:700;text-anchor:middle;paint-order:stroke;stroke-linejoin:round}</style>
  <linearGradient id="cream" x1="0" y1="0" x2="0" y2="1"><stop offset=".2" stop-color="#ffffff"/><stop offset=".9" stop-color="#ffe6b4"/></linearGradient>
  <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset=".15" stop-color="#fff0a8"/><stop offset=".5" stop-color="#ffcb45"/><stop offset=".9" stop-color="#ee9420"/></linearGradient>
  <radialGradient id="sky" cx=".5" cy=".42" r=".8"><stop offset="0" stop-color="#ffd48a"/><stop offset=".45" stop-color="#7fb0cf"/><stop offset="1" stop-color="#21508f"/></radialGradient></defs>`
const name = (attrs) => `<text ${attrs}><tspan fill="url(#cream)">Castle</tspan><tspan dx="26" fill="url(#gold)">Boom</tspan></text>`
const lockup = () => {
  const k = 764 / EW, at = `x="${PLAQUE.x}" font-size="150" textLength="${EW * 0.83}" lengthAdjust="spacingAndGlyphs"`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 768 768" width="768" height="768">${defs}
  <g transform="translate(2 ${(768 - EH * k) / 2}) scale(${k})"><image href="${emblem}" width="${EW}" height="${EH}"/>
  <g stroke="${INK}">${name(`${at} y="${PLAQUE.y + 60}" stroke-width="30"`)}${name(`${at} y="${PLAQUE.y + 52}" stroke-width="22"`)}</g></g></svg>`
}
/** The castle on an evening sky, standing on the icon's lower edge. `pad`: a maskable icon keeps its corners free. */
const icon = (round, pad) => {
  const k = pad ? 0.74 : 1.04, foot = pad ? 424 : 482
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 512 512" width="512" height="512">${defs}
  <clipPath id="c"><rect width="512" height="512" rx="${round}"/></clipPath><clipPath id="k"><rect width="${EW}" height="${FOOT}"/></clipPath><g clip-path="url(#c)"><rect width="512" height="512" fill="url(#sky)"/>
  <g transform="translate(${256 - EW * k / 2} ${foot - FOOT * k}) scale(${k})"><g clip-path="url(#k)"><image href="${emblem}" width="${EW}" height="${EH}"/></g></g>
  <path d="M0 ${foot - 10}Q256 ${foot - 26} 512 ${foot - 10}V512H0z" fill="${INK}"/><path d="M0 ${foot - 2}Q256 ${foot - 18} 512 ${foot - 2}V512H0z" fill="#4f7a34"/></g></svg>`
}

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe' })
const shot = async (svg, size, scale) => {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: scale })
  await page.setContent(`<style>body{margin:0}svg{display:block}</style>${svg}`)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(150)
  const png = await page.screenshot({ omitBackground: true })
  await page.close()
  return png
}
const logoDir = join(ROOT, 'public/images/logo'), icons = join(ROOT, 'public/icons')
mkdirSync(logoDir, { recursive: true })
try {
  const big = await shot(lockup(), 768, 2)
  const L = (n) => join(logoDir, `castle-boom-logo-square-${n}`)
  await sharp(big).resize(256).webp({ quality: 88, alphaQuality: 95 }).toFile(L('256.webp'))
  await sharp(big).resize(512).png({ palette: true, quality: 90 }).toFile(L('512.png'))
  await sharp(big).resize(768).webp({ quality: 88, alphaQuality: 95 }).toFile(L('768.webp'))
  const app = await shot(icon(96, 0), 512, 2), mask = await shot(icon(0, 1), 512, 2)
  await sharp(app).resize(512).png({ palette: true, quality: 92 }).toFile(join(icons, 'icon-512.png'))
  await sharp(app).resize(192).png({ palette: true, quality: 92 }).toFile(join(icons, 'icon-192.png'))
  await sharp(mask).resize(512).png({ palette: true, quality: 92 }).toFile(join(icons, 'icon-maskable-512.png'))
  await sharp(mask).resize(180).png({ palette: true, quality: 92 }).toFile(join(icons, 'apple-touch-icon.png'))
  // (A painting in an SVG's clothes: the page links it for sharp tabs.)
  const small = (await sharp(app).resize(192).webp({ quality: 86, alphaQuality: 95 }).toBuffer()).toString('base64')
  writeFileSync(join(icons, 'icon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192"><image href="data:image/webp;base64,${small}" width="192" height="192"/></svg>\n`)
  // favicon.ico: three PNGs behind one directory.
  const sizes = [16, 32, 48], pngs = await Promise.all(sizes.map(s => sharp(app).resize(s).png().toBuffer()))
  const head = Buffer.alloc(6 + 16 * sizes.length)
  head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4)
  let at = head.length
  sizes.forEach((s, i) => { const o = 6 + 16 * i; head[o] = s; head[o + 1] = s; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(pngs[i].length, o + 8); head.writeUInt32LE(at, o + 12); at += pngs[i].length })
  writeFileSync(join(ROOT, 'public/favicon.ico'), Buffer.concat([head, ...pngs]))
} finally { await browser.close() }
