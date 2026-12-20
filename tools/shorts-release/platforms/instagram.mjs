/**
 * Instagram Reels: instagram.com's own "create" dialog (a video post IS a Reel).
 *
 * Instagram's markup is generated class soup; the stable hooks are aria-labels
 * and button words, which follow the account's language. Both German (what the
 * account uses) and English are matched:
 *   svg[aria-label=Beitrag|New post|Create]        the sidebar's create button
 *   [role=dialog] input[type=file]                 the file (accepts video/mp4)
 *   "OK"                                           "video posts are now shared as reels" notice, if shown
 *   svg[aria-label="Zuschnitt auswählen"|"Select crop"] → "Original"
 *                                                  THE CROP DEFAULTS TO SQUARE: without this the Reel
 *                                                  loses the top and bottom of a 9:16 video
 *   "Weiter"/"Next" twice                          crop → edit (cover, trim) → caption
 *   [role=dialog] [contenteditable=true]           the caption (a Lexical editor: type it, real keys)
 *   "Teilen"/"Share"                               post
 *   success: the dialog says "Dein Reel wurde geteilt" / "Your reel has been shared". NOT "Wird geteilt"
 *                                                  ("being shared", the upload still running): closing the tab
 *                                                  then aborts the post, silently
 *
 * Instagram caps a post at FIVE hashtags (Dec 2025) and the caption at 2200
 * characters. A typed #tag opens a suggestion list where Enter would pick an
 * entry, so line breaks are Shift+Enter and every tag is closed with a space.
 * A tab of its own is opened each run; the user's own tabs are never touched.
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, win32 } from 'node:path'

const SHOT_DIR = process.env.SHORTS_SHOTS ?? 'preview-videos/.shorts-release'
const word = (de, en) => new RegExp(`^\\s*(${de}|${en})\\s*$`, 'i')

export const publishInstagram = async ({ context, cfg, root, opts = {}, log = console.log }) => {
  const video = resolve(root, cfg.video)
  const hash = createHash('sha256').update(readFileSync(video)).digest('hex')
  const stateFile = resolve(root, 'tools/shorts-release/instagram.state.json')
  const state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : {}
  if (state.videoSha256 === hash && state.posted && !opts.force) { log('instagram: this file is already posted (--force posts it again)'); return state }
  const caption = cfg.instagram.caption
  if (caption.join('\n').length > 2200) throw new Error('instagram: caption over 2200 characters')
  if ((caption.join(' ').match(/#\w+/g) ?? []).length > 5) throw new Error('instagram: more than 5 hashtags (the platform limit)')

  // our own tab from an earlier (dry) run, never the user's: close it without its "discard?" prompt
  for (const p of context.pages().filter(p => p.__shortsIg && !p.isClosed())) await p.close({ runBeforeUnload: false }).catch(() => {})
  const page = await context.newPage()
  page.__shortsIg = true
  const dialog = page.locator('[role=dialog]').last()
  const button = (re) => dialog.locator('div[role=button], button').filter({ hasText: re }).first()
  const shot = (n) => page.screenshot({ path: resolve(root, SHOT_DIR, `instagram-${n}.png`) }).catch(() => {})
  await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 90000 })
  await page.bringToFront()
  await page.locator('svg[aria-label="Beitrag"], svg[aria-label="New post"], svg[aria-label="Create"]').first().click({ timeout: 60000 })
  await page.waitForTimeout(1500)
  if (!(await page.locator('[role=dialog] input[type=file]').count())) {
    // a submenu (Post / Live / Ad): its own "post" entry
    await page.locator('svg[aria-label="Beitrag"], svg[aria-label="Post"]').nth(1).click()
    await page.waitForTimeout(1500)
  }
  await page.locator('[role=dialog] input[type=file]').first().setInputFiles(process.platform === 'win32' ? win32.normalize(video) : video)
  log('instagram: file selected')
  await page.waitForTimeout(4000)
  const ok = button(word('OK', 'OK'))
  if (await ok.isVisible().catch(() => false)) await ok.click()
  await page.locator('[role=dialog] svg[aria-label="Zuschnitt auswählen"], [role=dialog] svg[aria-label="Select crop"]').first().click({ timeout: 60000 })
  await page.waitForTimeout(800)
  await dialog.getByText(word('Original', 'Original')).first().click()
  await page.waitForTimeout(800)
  await shot('crop')
  for (const step of ['edit', 'caption']) {
    await button(word('Weiter', 'Next')).click()
    await page.waitForTimeout(2500)
    log(`instagram: → ${step}`)
  }
  const editor = page.locator('[role=dialog] [contenteditable=true]').first()
  await editor.click()
  for (let i = 0; i < caption.length; i++) {
    if (i) await page.keyboard.press('Shift+Enter')
    for (const w of caption[i].split(/( )/)) {
      if (!w) continue
      await page.keyboard.type(w, { delay: /^#/.test(w) ? 30 : 4 })
      if (/^#\w+$/.test(w)) { await page.waitForTimeout(600); await page.keyboard.type(' '); await page.waitForTimeout(300) }
    }
  }
  const typed = (await editor.innerText()).trim()
  log(`instagram: caption ${typed.length} chars, starts "${typed.slice(0, 40)}…"`)
  await shot('form')
  if (opts.dryRun) { log('instagram: dry run, the dialog is left open and NOT shared'); return { dryRun: true } }

  await button(word('Teilen', 'Share')).click()
  log('instagram: sharing…')
  await page.waitForFunction(() => [...document.querySelectorAll('[role=dialog]')].some(d => /wurde geteilt|wurden geteilt|has been shared|was shared/i.test(d.innerText)), null, { timeout: 600000 })
  await shot('posted')
  const out = { videoSha256: hash, posted: true, postedAt: new Date().toISOString() }
  writeFileSync(stateFile, JSON.stringify(out, null, 2) + '\n')
  log('instagram: shared')
  // close the success dialog and the tab (ours)
  await page.keyboard.press('Escape').catch(() => {})
  await page.waitForTimeout(1000)
  await page.close().catch(() => {})
  return out
}
