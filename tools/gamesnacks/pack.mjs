#!/usr/bin/env node
// ─── node tools/gamesnacks/pack.mjs [--version x.y.z] ───────────────────────
//
// The tail of `pnpm build:gamesnacks`. Turns Vite's output into the folder the
// GameSnacks Developer Console takes ("Upload new game" → drag the folder),
// and refuses one its review would reject:
//
//   1. COPY the runtime files into `dist-gamesnacks/upload/`, every path
//      lowercased ("all file names and paths must be lowercase", RFC 3986
//      unreserved characters only). The game builds its runtime URLs through
//      `servedPath()`, which lowercases them the same way.
//      HTML comments and the classic scripts' comments are stripped on the
//      way: they talk about other portals, and the upload is read by hand.
//   2. GATES on the runtime files:
//        • the SDK is used and NOT loaded by us (no gamesnacks.js, no
//          adsbygoogle.js — the host injects `window.GameSnacks`);
//        • no other portal, ad stack, analytics or our leaderboard endpoint;
//        • no absolute URL to anywhere (no external calls, no external links);
//        • no CSP meta tag; the storage shim runs in memory-only mode;
//        • one explicit <head> and one <body>;
//        • no dev tooling (the policy's DEV_TOOL_MARKERS);
//        • each file < 10 MiB, all files ≤ 100 MiB, the initial download
//          (index.html and everything it references) < 15 MiB (warn > 5 MiB).
//   3. MARKETING images into `upload/marketing/` at the required sizes (and the
//      optional smaller ones), flattened to JPEG — no transparency.
//   4. `game.json` with the explicit `files` list, then a check of its fields
//      against the documented limits.
//   5. A real PKZIP of the folder (`dist-gamesnacks/castle-boom-gamesnacks.zip`),
//      for archiving and for any channel that wants an archive.
//
// No network, no browser.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

import { inspectZip, zipDir } from '../poki-deploy/lib/zip.mjs'
import { bold, bytes, die, fail, info, pass, step, warn } from '../poki-deploy/lib/log.mjs'
import { ANALYTICS, FOREIGN_PORTALS, LEADERBOARD_WORKER } from '../playgama-release/gates.mjs'
import {
  GAMESNACKS_MARKETING_DIR,
  GAMESNACKS_OUT_DIR,
  GAMESNACKS_UPLOAD_DIR,
  GAMESNACKS_ZIP,
  isValidGameSnacksPath
} from '../../src/platforms/gamesnacks/release.ts'
import { DEV_TOOL_MARKERS } from '../../src/platforms/policy.ts'
import config from './gamesnacks.config.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(here, '..', '..')
const require = createRequire(join(ROOT, 'package.json'))
const sharp = require('sharp')
// esbuild is Vite's own dependency (not hoisted under pnpm): resolve it from there.
const esbuild = createRequire(require.resolve('vite/package.json'))('esbuild')

const MiB = 1024 * 1024
const LIMIT_FILE = 10 * MiB
const LIMIT_TOTAL = 100 * MiB
const LIMIT_INITIAL = 15 * MiB
const TARGET_INITIAL = 5 * MiB
const TEXT = /\.(html?|js|mjs|css|json|svg|txt|webmanifest)$/i

const GENRES = ['Action', 'Adventure', 'Arcade', 'Board', 'Card', 'Casino', 'Educational', 'Music', 'Puzzle', 'Racing', 'Role playing', 'Simulation', 'Sports', 'Strategy', 'Trivia', 'Word']
const ORIENTATIONS = ['Any', 'Landscape', 'Portrait']

/** Other portals for THIS build: the shared list, plus the two the Playgama
 *  build is allowed to name and this one is not. */
const FOREIGN = [
  ...FOREIGN_PORTALS,
  { portal: 'Playgama', re: /playgama/i },
  { portal: 'YouTube Playables', re: /\bytgame\b|youtube\.com\/game_api/i }
]

/** Absolute URLs the runtime may contain: XML namespaces (never fetched). */
const URL_ALLOW = [
  /^https?:\/\/www\.w3\.org\//,
  // Text inside libraries, never requested: Vue's production error message
  // names its docs page; a three.js shader comment cites a paper.
  /^https:\/\/vuejs\.org\/error-reference\//,
  /^https:\/\/jcgt\.org\/published\//,
  /^http:\/\/ns\.adobe\.com\//,
  /^http:\/\/purl\.org\//
]

const args = process.argv.slice(2)
const argVersion = (() => {
  const i = args.indexOf('--version')
  return i >= 0 ? args[i + 1] : process.env.GAMESNACKS_VERSION
})()

const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const p = join(dir, name)
  return statSync(p).isDirectory() ? walk(p) : [p]
})
const rel = (base, p) => relative(base, p).split(sep).join('/')

const outAbs = join(ROOT, GAMESNACKS_OUT_DIR)
const upAbs = join(ROOT, GAMESNACKS_UPLOAD_DIR)
if (!existsSync(join(outAbs, 'index.html'))) {
  die(`${GAMESNACKS_OUT_DIR}/index.html is missing`, 'run the Vite build first (pnpm build:gamesnacks does both)')
}

let failures = 0
const bad = (msg, detail) => { failures++; fail(msg, detail) }

// ── 1. Copy, lowercased ────────────────────────────────────────────────────
step('Copy the runtime files (lowercased)')
rmSync(upAbs, { recursive: true, force: true })
mkdirSync(upAbs, { recursive: true })
const runtime = []
const seen = new Map()
let renamed = 0
for (const abs of walk(outAbs)) {
  const from = rel(outAbs, abs)
  const to = from.toLowerCase()
  if (seen.has(to)) die(`two files lowercase to the same path: ${seen.get(to)} and ${from}`)
  seen.set(to, from)
  if (to !== from) renamed++
  const dest = join(upAbs, to)
  mkdirSync(dirname(dest), { recursive: true })
  if (/\.html?$/i.test(to)) {
    writeFileSync(dest, readFileSync(abs, 'utf8').replace(/<!--[\s\S]*?-->\s*/g, ''))
  } else if (/^js\/.+\.js$/.test(to)) {
    // The classic scripts copied from public/js — no minifier touched them.
    const code = readFileSync(abs, 'utf8')
    writeFileSync(dest, esbuild.transformSync(code, { loader: 'js', legalComments: 'none', minifyWhitespace: true, minifySyntax: false, minifyIdentifiers: false }).code)
  } else {
    copyFileSync(abs, dest)
  }
  runtime.push(to)
}
runtime.sort()
pass(`${runtime.length} runtime files`, `${renamed} renamed to lowercase`)

// ── 2. Gates ───────────────────────────────────────────────────────────────
step('Gates')
const html = readFileSync(join(upAbs, 'index.html'), 'utf8')

for (const p of runtime) {
  if (!isValidGameSnacksPath(p)) bad(`invalid file path: ${p}`, 'lowercase a-z 0-9 - . _ ~ only, / separators')
}

// Tags only: inline scripts and styles may say "<head>" in a string or comment.
const markup = html.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<style\b[\s\S]*?<\/style>/gi, '')
const heads = (markup.match(/<head[\s>]/gi) ?? []).length
const bodies = (markup.match(/<body[\s>]/gi) ?? []).length
if (heads !== 1 || bodies !== 1) bad(`index.html has ${heads} <head> and ${bodies} <body> tags`, 'exactly one explicit each')
else pass('index.html: one explicit <head>, one <body>')

if (/http-equiv=["']?content-security-policy/i.test(html)) bad('index.html carries a CSP meta tag')
if (!/<script[^>]+storage-shim\.js[^>]*data-memory-only/i.test(html)) bad('the storage shim is not in memory-only mode', 'vite.config.ts → gamesnacks-memory-storage')
else pass('storage shim: memory-only mode')
if (/visibilitychange|document\.hidden|visibilityState/.test(html)) bad('index.html uses the Page Visibility API', 'the loader mini-game (src/utils/loaderGame) must not')
else pass('loader mini-game: no Page Visibility API')

const allText = runtime.filter((p) => TEXT.test(p))
let sdkUsed = false
const hits = []
for (const p of allText) {
  const text = readFileSync(join(upAbs, p), 'utf8')
  const lower = text.toLowerCase()
  if (/\bGameSnacks\b/.test(text) && p.startsWith('assets/')) sdkUsed = true
  for (const { portal, re } of FOREIGN) {
    const m = text.match(re)
    if (m) hits.push(`${p}: "${m[0]}" (${portal})`)
  }
  const a = text.match(ANALYTICS)
  if (a) hits.push(`${p}: "${a[0]}" (analytics)`)
  const l = text.match(LEADERBOARD_WORKER)
  if (l) hits.push(`${p}: "${l[0]}" (leaderboard endpoint)`)
  for (const needle of ['adsbygoogle', 'pagead2.googlesyndication', 'gamesnacks.js', 'embed.gamesnacks.com', 'imasdk.googleapis.com', 'doubleclick.net']) {
    if (lower.includes(needle)) hits.push(`${p}: "${needle}" (the host injects the SDK and the ads)`)
  }
  for (const { text: marker, why } of DEV_TOOL_MARKERS) {
    if (text.includes(marker)) hits.push(`${p}: "${marker}" (${why})`)
  }
  for (const m of text.matchAll(/\b(?:https?|wss?|ftp):\/\/[^\s"'`)<>\\]+/gi)) {
    if (!URL_ALLOW.some((re) => re.test(m[0]))) hits.push(`${p}: absolute URL ${m[0].slice(0, 90)}`)
  }
  for (const m of text.matchAll(/["'(=]\s*\/\/[a-z0-9-]+\.[a-z0-9.-]+\//gi)) {
    hits.push(`${p}: protocol-relative URL ${m[0].slice(0, 90)}`)
  }
}
if (!sdkUsed) bad('the GameSnacks SDK is not referenced in the bundle', 'is VITE_APP_GAMESNACKS=true in .env.gamesnacks?')
else pass('GameSnacks SDK referenced; not loaded by the game')
if (hits.length) {
  const uniq = [...new Set(hits)]
  bad(`the upload carries what GameSnacks forbids (${uniq.length})`, '')
  for (const h of uniq.slice(0, 40)) info(h)
} else {
  pass('no other portal, ad stack, analytics, endpoint, absolute URL or dev tool', `${allText.length} text files`)
}

// Sizes.
let total = 0
for (const p of runtime) {
  const n = statSync(join(upAbs, p)).size
  total += n
  if (n >= LIMIT_FILE) bad(`${p} is ${bytes(n)}`, 'each file must be under 10 MiB')
}
if (total > LIMIT_TOTAL) bad(`runtime files total ${bytes(total)}`, 'limit 100 MiB')
else pass(`runtime total ${bytes(total)}`, 'limit 100 MiB')

// Initial download: index.html and everything it references directly (the
// entry chunk, its modulepreloads, CSS, the classic scripts, icons).
const initial = new Set(['index.html'])
for (const m of html.matchAll(/\b(?:src|href)=["']\.?\/?([^"'#?]+)["']/gi)) {
  const p = m[1].toLowerCase()
  if (runtime.includes(p)) initial.add(p)
}
let initialBytes = 0
for (const p of initial) initialBytes += statSync(join(upAbs, p)).size
if (initialBytes >= LIMIT_INITIAL) bad(`initial download ${bytes(initialBytes)}`, 'must be under 15 MiB')
else if (initialBytes >= TARGET_INITIAL) warn(`initial download ${bytes(initialBytes)}`, 'should be under 5 MiB')
else pass(`initial download ${bytes(initialBytes)}`, `${initial.size} files; should be under 5 MiB`)

// ── 3. Marketing images ───────────────────────────────────────────────────
step('Marketing images')
const mk = join(upAbs, GAMESNACKS_MARKETING_DIR)
mkdirSync(mk, { recursive: true })
const img = async (srcRel, outName, w, h, { fit = 'cover' } = {}) => {
  const src = join(ROOT, srcRel)
  if (!existsSync(src)) die(`marketing source missing: ${srcRel}`)
  const out = `${GAMESNACKS_MARKETING_DIR}/${outName}`
  await sharp(src).resize(w, h, { fit, kernel: 'lanczos3' }).flatten({ background: '#0a1224' }).jpeg({ quality: 90, mozjpeg: true }).toFile(join(upAbs, out))
  const meta = await sharp(join(upAbs, out)).metadata()
  if (meta.width !== w || meta.height !== h || meta.hasAlpha) bad(`${out}: ${meta.width}x${meta.height}${meta.hasAlpha ? ' with alpha' : ''}`, `want ${w}x${h}, opaque`)
  return { size: { width: w, height: h }, src: out }
}
const srcSize = async (p) => {
  const m = await sharp(join(ROOT, p)).metadata()
  return { w: m.width, h: m.height }
}

const banner = await srcSize(config.marketing.horizontalBanner)
if (banner.w * 9 !== banner.h * 16 || banner.w < 1920) bad(`horizontal banner source is ${banner.w}x${banner.h}`, 'need 16:9 at ≥ 1920x1080')
const vbanner = await srcSize(config.marketing.verticalBanner)
if (vbanner.w * 16 !== vbanner.h * 9 || vbanner.w < 1080) bad(`vertical banner source is ${vbanner.w}x${vbanner.h}`, 'need 9:16 at ≥ 1080x1920')
const icon = await srcSize(config.marketing.gameIcon)
if (icon.w !== icon.h || icon.w < 512) bad(`game icon source is ${icon.w}x${icon.h}`, 'need square ≥ 512')

const horizontalBanners = [
  await img(config.marketing.horizontalBanner, 'banner-horizontal-1920x1080.jpg', 1920, 1080),
  await img(config.marketing.horizontalBanner, 'banner-horizontal-480x270.jpg', 480, 270),
  await img(config.marketing.horizontalBanner, 'banner-horizontal-240x135.jpg', 240, 135)
]
const verticalBanners = [
  await img(config.marketing.verticalBanner, 'banner-vertical-1080x1920.jpg', 1080, 1920),
  await img(config.marketing.verticalBanner, 'banner-vertical-270x480.jpg', 270, 480),
  await img(config.marketing.verticalBanner, 'banner-vertical-135x240.jpg', 135, 240)
]
const gameIcons = [
  await img(config.marketing.gameIcon, 'icon-512.jpg', 512, 512),
  await img(config.marketing.gameIcon, 'icon-256.jpg', 256, 256),
  await img(config.marketing.gameIcon, 'icon-128.jpg', 128, 128)
]
if (config.marketing.screenshots.length < 3) bad(`${config.marketing.screenshots.length} screenshots`, 'at least 3')
const screenshots = []
for (const [i, s] of config.marketing.screenshots.entries()) {
  const { w, h } = await srcSize(s)
  const landscape = w * 9 === h * 16 && w >= 1920
  const portrait = w * 16 === h * 9 && w >= 1080
  if (!landscape && !portrait) { bad(`screenshot ${s} is ${w}x${h}`, '16:9 ≥ 1920x1080 or 9:16 ≥ 1080x1920'); continue }
  screenshots.push(await img(s, `screenshot-${i + 1}.jpg`, w, h))
}

// Developer logo: the configured one, else a plain wordmark plate.
const devLogoOut = `${GAMESNACKS_MARKETING_DIR}/developer-logo-512.jpg`
if (config.developer.logo) {
  await img(config.developer.logo, 'developer-logo-512.jpg', 512, 512, { fit: 'contain' })
} else {
  const name = config.developer.name.replace(/[<>&]/g, '')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" fill="#0a1224"/><rect x="24" y="24" width="464" height="464" rx="48" fill="none" stroke="#f3c969" stroke-width="10"/><text x="256" y="286" font-family="Segoe UI, Arial, sans-serif" font-weight="800" font-size="${Math.min(96, Math.floor(600 / Math.max(4, name.length)))}" fill="#fff4d6" text-anchor="middle">${name}</text></svg>`
  await sharp(Buffer.from(svg)).flatten({ background: '#0a1224' }).jpeg({ quality: 92 }).toFile(join(upAbs, devLogoOut))
  warn('developer logo is a generated wordmark plate', 'set developer.logo in tools/gamesnacks/gamesnacks.config.mjs for a real studio logo')
}
const developerLogo = [{ size: { width: 512, height: 512 }, src: devLogoOut }]
pass(`marketing: ${horizontalBanners.length + verticalBanners.length} banners, ${gameIcons.length} icons, ${screenshots.length} screenshots, developer logo`)

// ── 4. game.json ───────────────────────────────────────────────────────────
step('game.json')
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
const version = String(argVersion || pkg.version)
const gameJson = {
  name: config.name,
  version,
  description: config.description,
  genres: config.genres,
  orientation: config.orientation,
  developer: { name: config.developer.name, logo: developerLogo },
  marketingAssets: { horizontalBanners, verticalBanners, screenshots, gameIcons },
  files: runtime
}
const len = (s) => [...s].length
if (len(gameJson.name) < 2 || len(gameJson.name) > 25) bad(`name "${gameJson.name}" is ${len(gameJson.name)} characters`, '2–25')
if (len(gameJson.developer.name) < 2 || len(gameJson.developer.name) > 25) bad(`developer name is ${len(gameJson.developer.name)} characters`, '2–25')
if (len(gameJson.description) > 150) bad(`description is ${len(gameJson.description)} characters`, '≤ 150')
if (!gameJson.genres.length || gameJson.genres.some((g) => !GENRES.includes(g))) bad(`genres ${JSON.stringify(gameJson.genres)}`, GENRES.join(', '))
if (!ORIENTATIONS.includes(gameJson.orientation)) bad(`orientation ${gameJson.orientation}`, ORIENTATIONS.join(', '))
if (!/^[0-9A-Za-z.+-]{1,64}$/.test(version)) bad(`version "${version}"`)
if (/\bbuy\b|\bpurchase\b/i.test(gameJson.description)) bad('the description says buy/purchase')
writeFileSync(join(upAbs, 'game.json'), JSON.stringify(gameJson, null, 2) + '\n')
for (const p of walk(upAbs).map((a) => rel(upAbs, a))) {
  if (!isValidGameSnacksPath(p)) bad(`invalid path in the upload: ${p}`)
}
pass(`game.json: "${gameJson.name}" v${version}, ${gameJson.files.length} files`, `genres ${gameJson.genres.join(', ')}, orientation ${gameJson.orientation}`)

// ── 5. Zip ─────────────────────────────────────────────────────────────────
step('Zip')
const zipAbs = join(ROOT, GAMESNACKS_ZIP)
rmSync(zipAbs, { force: true })
zipDir(upAbs, zipAbs)
const z = inspectZip(zipAbs)
if (!z.ok) bad(`${GAMESNACKS_ZIP} is not a valid zip: ${z.why}`)
else pass(`${GAMESNACKS_ZIP}`, `${bytes(statSync(zipAbs).size)}`)

if (failures) die(`${failures} gate(s) failed — the upload would be rejected`)
console.log(`\n   ${bold('Ready:')} drag ${GAMESNACKS_UPLOAD_DIR}/ into GameSnacks Developer Console → Manage games → Upload new game.`)
