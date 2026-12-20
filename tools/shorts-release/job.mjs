/**
 * A bridge job (see bridge.mjs): run one platform of the release over the
 * held connection.  arg = { platform: 'youtube'|'tiktok'|'instagram', dryRun, force, config }
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const here = dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1'))
const root = resolve(here, '../..')

export default async ({ browser, context, log, arg = {} }) => {
  const cfg = JSON.parse(readFileSync(resolve(root, arg.config ?? 'tools/shorts-release/shorts.json'), 'utf8'))
  const opts = { dryRun: !!arg.dryRun, force: !!arg.force }
  const mod = await import(`${pathToFileURL(resolve(here, 'platforms', `${arg.platform}.mjs`)).href}?t=${Date.now()}`)
  const fn = { youtube: mod.publishYouTube, tiktok: mod.publishTikTok, instagram: mod.publishInstagram }[arg.platform]
  if (!fn) throw new Error(`unknown platform ${arg.platform}`)
  return fn({ browser, context, cfg, root, opts, log })
}
