/**
 * TikTok: TikTok Studio's web uploader (tiktok.com/tiktokstudio/upload).
 *
 * The page's stable hooks are its `data-e2e` attributes, never its words (the
 * Studio follows the account's language; it was German here):
 *   input[type=file]                       the video (hidden; set it directly)
 *   [data-e2e=upload_status_container]     the upload card: done when it shows the file's size
 *   [data-e2e=caption_container] .public-DraftEditor-content   the caption, a DraftJS editor
 *   [data-e2e=post_video_button]           post ("Veröffentlichen")
 *   visibility defaults to everyone, posting to "now"
 *
 * The caption: DraftJS keeps its own model, so assigning text does nothing;
 * click, select all, delete, then TYPE it (real key events). A typed `#tag`
 * opens a suggestion list; when its first entry is exactly the tag, Enter
 * takes it (a real hashtag link), otherwise a space closes the list and the
 * text stays a plain tag. TikTok caps a post at FIVE hashtags (Aug 2025) and
 * the caption at 4000 characters.
 *
 * Posting cannot be undone from here: the state file records the post, and
 * a re-run with the same file refuses to post again unless --force.
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, win32 } from 'node:path'

const URL_UPLOAD = 'https://www.tiktok.com/tiktokstudio/upload?from=creator_center&tab=video'
const SHOT_DIR = process.env.SHORTS_SHOTS ?? 'preview-videos/.shorts-release'

const typeCaption = async (page, editor, lines, log) => {
  await editor.click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.press('Delete')
  await page.waitForTimeout(300)
  for (let i = 0; i < lines.length; i++) {
    if (i) { await page.keyboard.press('Enter'); await page.waitForTimeout(80) }
    // words, so a hashtag can be confirmed on its own
    const words = lines[i].split(/( )/)
    for (const w of words) {
      if (!w) continue
      if (/^#\w+$/.test(w)) {
        await page.keyboard.type(w, { delay: 40 })
        // the list loads after a beat: poll up to 6 s for an entry that IS the tag, and click it
        // (only a picked entry becomes a hashtag link; typed text plus a space stays plain text)
        let picked = null
        for (let t = 0; t < 20 && !picked; t++) {
          await page.waitForTimeout(300)
          picked = await page.evaluate((tag) => {
            const items = [...document.querySelectorAll('.mention-list-popover [class*="item"], [class*="hashtag-suggestion"] [class*="item"], [class*="hash-tag"]')]
            const hit = items.find(e => e.getBoundingClientRect().height > 0 && e.innerText.trim().split('\n')[0].toLowerCase() === tag.toLowerCase())
            if (!hit) return null
            hit.scrollIntoView({ block: 'nearest' })
            const r = hit.getBoundingClientRect()
            return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
          }, w)
        }
        if (picked) { await page.mouse.click(picked.x, picked.y); log(`tiktok: ${w} (linked)`) } else { await page.keyboard.type(' '); log(`tiktok: ${w} (no suggestion: plain text)`) }
        await page.waitForTimeout(300)
      } else await page.keyboard.type(w, { delay: 4 })
    }
  }
}

export const publishTikTok = async ({ context, cfg, root, opts = {}, log = console.log }) => {
  const video = resolve(root, cfg.video)
  const hash = createHash('sha256').update(readFileSync(video)).digest('hex')
  const stateFile = resolve(root, 'tools/shorts-release/tiktok.state.json')
  const state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : {}
  if (state.videoSha256 === hash && state.posted && !opts.force) { log('tiktok: this file is already posted (--force posts it again)'); return state }

  const page = context.pages().find(p => p.url().startsWith('https://www.tiktok.com/tiktokstudio/upload')) ?? await context.newPage()
  // a half-filled upload asks "leave?" on navigation: yes, this run starts it over
  if (!page.__shortsDialogs) { page.__shortsDialogs = true; page.on('dialog', d => d.accept().catch(() => {})) }
  await page.bringToFront()
  await page.goto(URL_UPLOAD, { waitUntil: 'domcontentloaded', timeout: 90000 })
  await page.locator('input[type=file]').first().waitFor({ state: 'attached', timeout: 60000 })
  await page.locator('input[type=file]').first().setInputFiles(process.platform === 'win32' ? win32.normalize(video) : video)
  log('tiktok: uploading…')
  const editor = page.locator('[data-e2e=caption_container] .public-DraftEditor-content')
  await editor.waitFor({ timeout: 120000 })
  // done uploading: the card shows the size in brackets, FULL-WIDTH ones (U+FF08/FF09) in some locales
  await page.waitForFunction(() => /[(（]\s*[\d.,]+\s*[KMG]B\s*[)）]/i.test(document.querySelector('[data-e2e=upload_status_container]')?.innerText ?? ''), null, { timeout: 600000 })
  await page.waitForTimeout(1500)
  await typeCaption(page, editor, cfg.tiktok.caption, log)
  const shown = (await editor.innerText()).trim()
  log(`tiktok: caption ${shown.length} chars`)
  await page.screenshot({ path: resolve(root, SHOT_DIR, 'tiktok-form.png'), fullPage: true })
  if (opts.dryRun) { log('tiktok: dry run, the form is left filled and NOT posted'); return { dryRun: true } }

  const post = page.locator('[data-e2e=post_video_button]')
  await page.waitForFunction(() => { const b = document.querySelector('[data-e2e=post_video_button]'); return b && !b.disabled && b.getAttribute('aria-disabled') !== 'true' && b.getAttribute('data-disabled') !== 'true' }, null, { timeout: 300000 })
  await post.click()
  // a "post anyway?" style confirm (content check still running) answers with its primary button
  await page.waitForTimeout(2500)
  const confirm = page.locator('.TUXModal button.TUXButton--primary, [role=dialog] button[class*=primary]').first()
  if (await confirm.isVisible().catch(() => false)) { log('tiktok: confirming the post dialog'); await confirm.click() }
  // success: Studio leaves the upload page for the content list
  await page.waitForURL(u => !String(u).includes('/tiktokstudio/upload'), { timeout: 180000 })
  const out = { videoSha256: hash, posted: true, postedAt: new Date().toISOString(), after: page.url() }
  writeFileSync(stateFile, JSON.stringify(out, null, 2) + '\n')
  await page.waitForTimeout(4000)
  await page.screenshot({ path: resolve(root, SHOT_DIR, 'tiktok-posted.png') })
  log(`tiktok: posted (${page.url()})`)
  return out
}
