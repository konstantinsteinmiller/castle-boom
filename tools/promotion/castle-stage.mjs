#!/usr/bin/env node
/**
 * Castle Boom's cover scenes, staged in the running battle engine (`dev/battle.html`): the game's own castle, figures and cannon,
 * posed for one picture. The picture is the plate the painter gets, and the "unpainted" cover it is compared with.
 *
 *   node tools/promotion/castle-stage.mjs <dev server url> <out dir> [scene ...]
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const { chromium } = createRequire(join(ROOT, 'package.json'))('playwright-core')

/** Castle, then what is posed (runs in the page: `m` the battle, `T` helpers), camera [from, at, fov]. */
export const SCENES = {
  king: { n: 4, pose: `
    const k = m.king.root.position
    T.play(m.king, 'panic', 0.55); m.king.root.rotation.y = 0.1
    T.ball(k.x + 2.0, k.y + 1.5, k.z + 3.0, 0.85)
    return [[k.x + 0.9, k.y + 2.7, k.z + 7.2], [k.x + 0.55, k.y + 2.35, k.z], 40]` },
  gunner: { n: 6, pose: `
    T.field(0, 48, 0.12, 0.16)
    T.play(m.gunner, 'gunnerFire', 0.5); m.gunner.root.position.set(-3.7, 0, 45.6); m.gunner.root.rotation.y = 2.9
    return [[-1.2, 2.2, 36.6], [-1.3, 3.2, 48], 46]` },
  clash: { n: 4, pose: `
    T.field(-1.5, 40, -0.12, 0.42)
    T.play(m.gunner, 'gunnerFire', 0.5); m.gunner.root.position.set(-5.4, 0, 38.4); m.gunner.root.rotation.y = 1.9
    T.break(0.9)
    return [[-7.5, 2.6, 49.5], [0.5, 9.5, 14], 50]` },
  tower: { n: 7, pose: `
    T.break(1.25)
    return [[T.at.x + 10, T.at.y - 14, T.at.z + 24], [T.at.x + 1, T.at.y + 1, T.at.z], 50]` }
}

const HELPERS = `
  const m = __b.mode, THREE = { Vector3: m.camera.position.constructor }
  const { MOVES } = await import('/src/game/battle/moves.ts')
  const { ballGeometry, ballMaterial } = await import('/src/game/battle/cannon.ts')
  const Mesh = m.gun.axle.constructor
  const T = {
    play(rig, move, share) { rig.play ? rig.play(MOVES[move], 0) : 0; for (let k = 0; k < 24; k++) rig.update(MOVES[move].dur * share / 24) },
    ball(x, y, z, r) { const b = new Mesh(ballGeometry(), ballMaterial()); b.position.set(x, y, z); b.scale.setScalar(r); m.scene.add(b) },
    /** The cannon out in the field before the castle, no fort round it. */
    field(x, z, yaw, pitch) { m.gun.root.position.set(x, 0, z); m.gun.yaw = yaw; m.gun.pitch = pitch; m.gun.update(0) },
    at: null,
    /** The tallest tower breaks some storeys under its top, and is caught as it falls. */
    break(s) {
      const c = m.castle, up = c.cells.filter(x => x.state === 'stands'), top = up.reduce((a, b) => b.k > a.k ? b : a)
      const own = up.filter(x => x.i === top.i && x.j === top.j), foot = own.find(x => x.k === top.k - 4)
      T.at = new THREE.Vector3(c.cx(foot), c.cy(foot), c.cz(foot))
      const near = up.filter(x => Math.abs(x.i - top.i) <= 1 && Math.abs(x.j - top.j) <= 1 && x.k === foot.k)
      for (const x of near) for (const h of c.blast(c.cx(x), c.cy(x), c.cz(x), 9000, 1.2)) if (h.killed) m.wall.shatter(h.cell, T.at.x, T.at.y, T.at.z + 2, 14)
      const pieces = c.loosen(); console.log('pieces', pieces.map(p => p.length).join())
      for (const piece of pieces) m.drop(piece, { x: T.at.x + 5, z: T.at.z + 4 })
      for (let t = 0; t < s; t += 1 / 60) { m.fall(1 / 60); m.debris.step(1 / 60); m.fx.update(1 / 60) }
    }
  }
`
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [url, out, ...only] = process.argv.slice(2)
  if (!out) throw new Error('usage: castle-stage.mjs <dev server url> <out dir> [scene ...]')
  mkdirSync(out, { recursive: true })
  const dir = mkdtempSync(join(tmpdir(), 'cb-stage-'))
  const ctx = await chromium.launchPersistentContext(dir, { executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, viewport: { width: 1376, height: 768 }, args: ['--use-angle=d3d11', '--enable-gpu'] })
  try {
    await Promise.all((only.length ? only : Object.keys(SCENES)).map(async (id) => {
      const s = SCENES[id], page = await ctx.newPage()
      page.on('console', (e) => { if (e.text().startsWith('pieces')) console.log(`  ${id}: ${e.text()}`) })
      page.on('pageerror', (e) => console.log(`  ${id}: ${e.message}`))
      await page.goto(`${url}/dev/battle.html?n=${s.n}&up=6`)
      await page.waitForFunction(() => document.title === 'ready', null, { timeout: 60000 })
      const png = await page.evaluate(`(async () => { __b.run(0.2); ${HELPERS}
        const [from, at, fov] = await (async () => { ${s.pose} })()
        m.camera.position.set(...from); m.camera.up.set(0, 1, 0); m.camera.fov = fov; m.camera.updateProjectionMatrix(); m.camera.lookAt(...at); m.camera.updateMatrixWorld(true)
        m.marks && (m.marks.root ? m.marks.root.visible = false : 0)
        m.render(0, 0); return document.querySelector('canvas').toDataURL('image/png') })()`)
      writeFileSync(join(out, `${id}.png`), Buffer.from(png.split(',')[1], 'base64'))
      console.log(`plate ${id}`)
    }))
  } finally { await ctx.close(); try { rmSync(dir, { recursive: true, force: true }) } catch { /* the browser still lets go of it */ } }
}
