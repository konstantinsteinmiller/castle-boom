/**
 * YouTube Shorts: Studio's ordinary upload wizard. A vertical video up to
 * 3 minutes becomes a Short by itself; the uploader is the project's
 * `tools/youtube/publish.mjs` (state file, draft recovery, test-id selectors).
 * Its config is written from shorts.json each run; its state file
 * (`youtube-short.state.json`) remembers the video, so a re-run with the same
 * file UPDATES the Short's details instead of posting it twice.
 *
 * Shorts take no custom thumbnail in Studio, so none is set.
 */
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export const publishYouTube = async ({ browser, cfg, root, opts = {}, log = console.log }) => {
  const configPath = resolve(root, 'tools/shorts-release/youtube-short.json')
  writeFileSync(configPath, JSON.stringify({ ...cfg.youtube, video: cfg.video, retireOld: 'keep' }, null, 2) + '\n')
  const { run } = await import(`${pathToFileURL(resolve(root, 'tools/youtube/publish.mjs')).href}?t=${Date.now()}`)
  await run({ browser, configPath, opts, log: (m) => log(`youtube: ${m}`) })
}
