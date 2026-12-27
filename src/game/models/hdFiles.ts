import type { BossId } from './bosses'

/**
 * ─── The sculpted bosses' files ──────────────────────────────────────────────
 *
 * What lies in src/assets/models/ (made in tools/blender/), by boss: a file is
 * named after him (blaze-master.bin → blazeMaster). A boss without one keeps
 * the model drawn in code.
 *   *.bin        his model
 *   lite/*.bin   the light one, for weak devices (the only one they download) and
 *                medium ones that struggle (engine/lightModels.ts)
 *   holo/*.bin   the figure over his pedestal in the Lab's hall, thinned out from
 *                the light one by `node tools/holo-models.mjs`
 *   small/*.bin  a figure of him shown small, on every device (the Scrapyard
 *                Master's and the Volt Master's little clones)
 *   figures/*.bin, figures/lite/*.bin, figures/*.webp
 *                the same for those who are no Core Master: the Crimson, the
 *                Steel Hound, the Icebreaker Brute, the Arc Spider, the Lodestone Golem, the Burrow Wyrm, the Puffer Matriarch, the Glitch Stalker, the Saw Gyro, the Sentinel Prototype, the Warden, the Bulwark, the Glow Stalker, the Grand Master Bot, Flux, the cannon he sees before him (fluxArm), and
 *                lite/shade.bin, a weak device's Shade (`figureRigs.ts`)
 *   review/*.bin not in the game yet: a sculpt waiting for the owner's yes,
 *                shown by the boss lab only
 *   *.webp       his portrait, baked by
 *                `node scripts/render-portraits.mjs <dev url> --hd`
 *
 * Addresses only, no model: `hdBosses.ts` fetches those. A build without
 * VITE_APP_HD_BOSSES=true (.env) gets `hdFiles.stub.ts` instead (vite.config.ts)
 * and ships none of the files.
 */

const full = import.meta.glob<string>('@/assets/models/*.bin', { query: '?url', import: 'default', eager: true })
const lite = import.meta.glob<string>('@/assets/models/lite/*.bin', { query: '?url', import: 'default', eager: true })
const holo = import.meta.glob<string>('@/assets/models/holo/*.bin', { query: '?url', import: 'default', eager: true })
const small = import.meta.glob<string>('@/assets/models/small/*.bin', { query: '?url', import: 'default', eager: true })
const faces = import.meta.glob<string>('@/assets/models/*.webp', { query: '?url', import: 'default', eager: true })

/** By boss: `…/blaze-master.bin` → `blazeMaster`. */
export const byBoss = (list: Record<string, string>): Partial<Record<BossId, string>> => Object.fromEntries(
  Object.entries(list).map(([path, url]) => [
    path.split('/').pop()!.replace(/\.\w+$/, '').replace(/-(\w)/g, (_, c: string) => c.toUpperCase()), url
  ])
)

export const SCULPTS = byBoss(full)
export const LITE_SCULPTS = byBoss(lite)
export const HOLO_SCULPTS = byBoss(holo)
export const SMALL_SCULPTS = byBoss(small)
export const FACES = byBoss(faces)

const figures = import.meta.glob<string>('@/assets/models/figures/*.bin', { query: '?url', import: 'default', eager: true })
const liteFigures = import.meta.glob<string>('@/assets/models/figures/lite/*.bin', { query: '?url', import: 'default', eager: true })
// (Nothing shows the Crimson's portrait yet: it is not shipped)
const figureFaces = import.meta.glob<string>(['@/assets/models/figures/*.webp', '!**/crimson.webp'], { query: '?url', import: 'default', eager: true })

export const FIGURE_SCULPTS = byBoss(figures) as Partial<Record<string, string>>
export const LITE_FIGURES = byBoss(liteFigures) as Partial<Record<string, string>>
export const FIGURE_FACES = byBoss(figureFaces) as Partial<Record<string, string>>
