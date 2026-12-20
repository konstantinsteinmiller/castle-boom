#!/usr/bin/env node
/**
 * ─── Release a Shorts trailer to YouTube Shorts, TikTok and Instagram Reels ──
 *
 *   pnpm release:shorts [--trailer] [--skip-cta] [--only youtube,tiktok,instagram]
 *                       [--dry-run] [--force] [shorts.json]
 *
 *   --trailer    record the 9:16 Shorts trailer first (`make.mjs --shorts`, ~10 min)
 *   --skip-cta   reuse the call-to-action cut on disk instead of rendering it again
 *   --only       a subset of platforms, in the order given
 *   --dry-run    fill every form, post nothing (TikTok and Instagram leave the
 *                filled form open for a look; YouTube leaves an unpublished DRAFT,
 *                so it is skipped in a dry run unless named with --only)
 *   --force      post again even though a platform's state file says this exact
 *                file is already up (YouTube instead updates the existing Short)
 *
 * Everything per release lives in `shorts.json`: the source trailer, the CTA
 * plate (text, colour, from-second, position), the output file, and each
 * platform's title / description / caption / hashtags / tags. Each platform
 * keeps `<platform>.state.json` (the file's sha256, the post's link), so a
 * re-run never double-posts.
 *
 * The browser is the user's own signed-in Brave over remote debugging
 * (brave://inspect/#remote-debugging). Brave asks to ALLOW the connection once
 * per run; the run holds that one connection for all three platforms, opens its
 * own tabs and never closes the user's.
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { browserEndpoint } from './lib/brave.mjs'
import { renderCta } from './cta.mjs'
import { publishYouTube } from './platforms/youtube.mjs'
import { publishTikTok } from './platforms/tiktok.mjs'
import { publishInstagram } from './platforms/instagram.mjs'

const here = dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1'))
const root = resolve(here, '../..')
const require = createRequire(resolve(root, 'package.json'))
const args = process.argv.slice(2)
const flag = (f) => args.includes(f)
const value = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : undefined }
const configPath = resolve(root, args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--only') ?? 'tools/shorts-release/shorts.json')
const opts = { dryRun: flag('--dry-run'), force: flag('--force') }
const only = value('--only')?.split(',').map(s => s.trim())
const platforms = only ?? (opts.dryRun ? ['tiktok', 'instagram'] : ['youtube', 'tiktok', 'instagram'])
const PUBLISH = { youtube: publishYouTube, tiktok: publishTikTok, instagram: publishInstagram }

const main = async () => {
  if (flag('--trailer')) {
    console.log('── recording the Shorts trailer')
    execFileSync(process.execPath, [resolve(root, 'tools/cinematic-trailer/make.mjs'), '--shorts'], { stdio: 'inherit', cwd: root })
  }
  if (!flag('--skip-cta')) { console.log('── rendering the call-to-action cut'); await renderCta({ configPath }) }
  const cfg = JSON.parse(readFileSync(configPath, 'utf8'))

  const endpoint = browserEndpoint()
  console.log(`── connecting to Brave: click "Allow" in its prompt (${endpoint})`)
  const browser = await require('playwright-core').chromium.connectOverCDP(endpoint, { timeout: 0 })
  const context = browser.contexts()[0]
  const results = {}
  try {
    for (const p of platforms) {
      if (!PUBLISH[p]) throw new Error(`unknown platform "${p}" (youtube, tiktok, instagram)`)
      console.log(`── ${p}`)
      try { results[p] = (await PUBLISH[p]({ browser, context, cfg, root, opts, log: console.log })) ?? 'done' } catch (e) { results[p] = `FAILED: ${e?.message ?? e}`; console.error(e?.stack ?? e) }
    }
  } finally {
    await browser.close().catch(() => {}) // over CDP: disconnects, the user's browser stays open
  }
  console.log('── summary')
  for (const [p, r] of Object.entries(results)) console.log(`${p}: ${typeof r === 'string' ? r : JSON.stringify(r)}`)
  if (Object.values(results).some(r => typeof r === 'string' && r.startsWith('FAILED'))) process.exit(1)
}

main().catch(e => { console.error(e?.stack ?? e); process.exit(1) })
