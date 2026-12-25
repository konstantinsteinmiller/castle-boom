#!/usr/bin/env node
/**
 * Bakes every Master's portrait (and Vex's) into public/images/masters/.
 *
 *   pnpm dev                                   (any free port)
 *   node scripts/render-portraits.mjs http://localhost:2194/
 *
 * The portraits are the in-mission ones (`models/portrait.ts`: the real rig,
 * a three-quarter turn, the mission's light rig), drawn by the game itself in
 * a headless Chrome and saved as small WebP files. The hub and the outro show
 * these files rather than drawing a rig: drawing one in the lab would compile
 * shader programs the lab never warmed up, and a compile is a stall.
 *
 * Re-run it whenever a boss model changes.
 *
 *   node scripts/render-portraits.mjs http://localhost:2194/ --hd
 *
 * bakes the sculpted bosses instead, larger, next to their models in
 * src/assets/models/ (the game shows those), and the Crimson, the Steel Hound
 * the Icebreaker Brute and the Arc Spider in its figures/. Without --hd the bosses are always
 * the drawn ones.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import sharp from 'sharp'

const BOSSES = ['scrapper', 'blazeMaster', 'frostMaster', 'voltMaster', 'galeMaster', 'magnetMaster',
  'drillMaster', 'tideMaster', 'neonMaster', 'rotorMaster', 'vexMk1']
const url = process.argv[2]
if (!url) {
  console.error('usage: node scripts/render-portraits.mjs <dev server url>')
  process.exit(1)
}
const root = fileURLToPath(new URL('..', import.meta.url))
const HD = process.argv.includes('--hd')
// `--only=blazeMaster,icebreakerBrute`: just these
const only = process.argv.find(a => a.startsWith('--only='))?.slice(7).split(',')
const wanted = (id) => !only || only.includes(id)
const out = HD ? `${root}src/assets/models` : `${root}public/images/masters`
mkdirSync(out, { recursive: true })
const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } })
  page.on('console', (m) => { if (m.type() !== 'debug') console.log('[page]', m.text().slice(0, 160)) })
  await page.goto(url, { waitUntil: 'load' })
  if (!/Mega Droid/.test(await page.title())) throw new Error(`${url} is not Mega Droid (title: ${await page.title()})`)
  await page.waitForFunction(async () => (await import('/src/game/engine/renderer.ts')).hasRenderer(), null, { timeout: 30000 })
  const sculpted = await page.evaluate(async (hd) => {
    const m = await import('/src/game/models/hdBosses.ts')
    const ids = Object.keys((await import('/src/game/models/hdFiles.ts')).SCULPTS)
    const { useHdRig } = await import('/src/game/models/bosses.ts')
    if (hd) await m.loadHdBosses(ids)
    else for (const id of ids) useHdRig(id, null)
    return ids
  }, HD)
  // Saved at the end: the dev server reloads the page when one of its files changes.
  const done = []
  // (`--figures`: only those who are no Core Master)
  for (const id of process.argv.includes('--figures') ? [] : (HD ? sculpted : BOSSES).filter(wanted)) {
    const dataUrl = await page.evaluate(async ([id, size]) => (await import('/src/game/models/portrait.ts')).renderPortrait(id, size), [id, HD ? 256 : 128])
    if (!dataUrl) throw new Error(`no portrait for ${id}`)
    const png = Buffer.from(dataUrl.split(',')[1], 'base64')
    const webp = await sharp(png).webp({ quality: 82, alphaQuality: 90, effort: 5 }).toBuffer()
    const name = HD ? id.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`) : id
    done.push([name, webp])
  }
  // Those who are no Core Master, next to their own models: the hound by its head.
  if (HD) {
    for (const id of ['crimson', 'steelHound', 'icebreakerBrute', 'arcSpider', 'lodestoneGolem', 'burrowWyrm', 'pufferMatriarch', 'glitchStalker', 'sawGyro', 'sentinelPrototype'].filter(wanted)) {
      const dataUrl = await page.evaluate(async (id) => {
        const { loadFigures } = await import('/src/game/models/hdBosses.ts')
        const { figureRig } = await import('/src/game/models/figureRigs.ts')
        const { renderPortrait } = await import('/src/game/models/portrait.ts')
        await loadFigures([id])
        const rig = figureRig(id)
        if (!rig) return null
        if (id === 'crimson') {
          const m = await import('/src/game/models/rival.ts')
          m.poseRival(rig, { ...m.newRivalPose(), time: 0.4 })
          return renderPortrait(id, 256, { rig })
        }
        if (id === 'icebreakerBrute') {
          const m = await import('/src/game/models/miniBoss/icebreakerBrute.ts')
          m.poseIcebreakerBrute(rig, { ...m.newBrutePose(), time: 0.6, heat: 1.15 })
          return renderPortrait(id, 256, { rig, crop: [0.55, 0.62] })
        }
        if (id === 'arcSpider') {
          // Its skull, fangs and all, between its first knees
          const m = await import('/src/game/models/miniBoss/arcSpider.ts')
          m.poseArcSpider(rig, { ...m.newSpiderPose(), time: 0.6, heat: 1.15 })
          // (Its colours are lifted against the Volt rooms' purple: not here)
          rig.mesh.material[0].color.setRGB(1.2, 1.2, 1.2)
          return renderPortrait(id, 256, { rig, min: { x: -0.5, y: 0.68, z: 0.5 }, max: { x: 0.5, y: 1.6, z: 1.2 }, crop: [1, 1] })
        }
        if (id === 'lodestoneGolem') {
          // Its scowl under the ore; its scrap out of the picture
          const m = await import('/src/game/models/miniBoss/lodestoneGolem.ts')
          const p = { ...m.newLodePose(), time: 0.6, heat: 1.15 }
          for (const s of p.scrap) s.s = 0
          m.poseLodestoneGolem(rig, p)
          return renderPortrait(id, 256, { rig, min: { x: -0.85, y: 1.75, z: 0 }, max: { x: 0.85, y: 3.3, z: 0.8 }, crop: [1, 1] })
        }
        if (id === 'burrowWyrm') {
          // Its head behind the drill, jaw open; its body out of the picture
          const m = await import('/src/game/models/miniBoss/burrowWyrm.ts')
          const p = { ...m.newWyrmPose(), time: 0.6, heat: 1.15, jaw: 0.35 }
          Object.assign(p.head, { x: 0, y: 1.5, z: 0, rx: 0, ry: 0 })
          m.poseBurrowWyrm(rig, p)
          return renderPortrait(id, 256, { rig, min: { x: -0.8, y: 0.75, z: 0 }, max: { x: 0.8, y: 2.35, z: 1.4 }, crop: [1, 1] })
        }
        if (id === 'pufferMatriarch') {
          // Her scowl under the crown; her little ones out of the picture
          const m = await import('/src/game/models/miniBoss/pufferMatriarch.ts')
          const p = { ...m.newPufferPose(), time: 0.6, heat: 1.15 }
          for (const s of p.escorts) s.s = 0
          m.posePufferMatriarch(rig, p)
          return renderPortrait(id, 256, { rig, min: { x: -1.4, y: -1.15, z: 0 }, max: { x: 1.4, y: 1.8, z: 1.3 }, crop: [1, 1] })
        }
        if (id === 'glitchStalker') {
          // Its visor in the dark of its hood, fins and all; blades and pixels out of the picture
          const m = await import('/src/game/models/miniBoss/glitchStalker.ts')
          m.poseGlitchStalker(rig, { ...m.newStalkerPose(), time: 0.6, heat: 1.15 })
          rig.bones.bits.scale.setScalar(0.001)
          return renderPortrait(id, 256, { rig, min: { x: -0.4, y: 1.66, z: 0 }, max: { x: 0.4, y: 2.46, z: 0.8 }, crop: [1, 1] })
        }
        if (id === 'sawGyro') {
          // Its one eye under the brow, petals and gimbal over it
          const m = await import('/src/game/models/miniBoss/sawGyro.ts')
          m.poseSawGyro(rig, { ...m.newGyroPose(), time: 0.6, heat: 1.15 })
          return renderPortrait(id, 256, { rig, min: { x: -1, y: 0.45, z: 0 }, max: { x: 1, y: 2.1, z: 1 }, crop: [1, 1] })
        }
        if (id === 'sentinelPrototype') {
          // Its red eye under the frown, the pod's tubes over it; its drones out of the picture
          const m = await import('/src/game/models/miniBoss/sentinelPrototype.ts')
          m.poseSentinel(rig, { ...m.newSentinelPose(), time: 0.6, heat: 1.15, drones: [0, 0, 0] })
          rig.bones.ring.scale.setScalar(0.001)
          return renderPortrait(id, 256, { rig, min: { x: -0.85, y: 1.35, z: 0 }, max: { x: 0.85, y: 2.95, z: 0.9 }, crop: [1, 1] })
        }
        const m = await import('/src/game/models/miniBoss/steelHound.ts')
        m.poseSteelHound(rig, { ...m.newHoundPose(), time: 0.6, heat: 1.15, howl: 0.12 })
        return renderPortrait(id, 256, { rig, min: { x: -0.35, y: 1.27, z: 0.7 }, max: { x: 0.49, y: 2.13, z: 1.8 }, crop: [1, 1] })
      }, id)
      if (!dataUrl) throw new Error(`no portrait for ${id}`)
      done.push([`figures/${id}`, await sharp(Buffer.from(dataUrl.split(',')[1], 'base64')).webp({ quality: 82, alphaQuality: 90, effort: 5 }).toBuffer()])
    }
  }
  for (const [name, webp] of done) {
    writeFileSync(`${out}/${name}.webp`, webp)
    console.log(`${name}.webp  ${(webp.length / 1024).toFixed(1)} KB`)
  }
} finally {
  await browser.close()
}
