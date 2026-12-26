#!/usr/bin/env node
// ─── pnpm promo:screens ────────────────────────────────────────────────────
// Gameplay screenshots for store pages, press and socials, out of the REAL
// game: each scene is played on the recorder's virtual clock and the frame at
// its chosen moment is kept (find a moment with `moments.mjs`). 1920x1080, into
// promotion/screens/ as NN-name.jpg and NN-name.webp, both compressed.
//
//   node tools/promotion/screens.mjs                  all of them
//   node tools/promotion/screens.mjs --only vex-roof,the-lab
//   node tools/promotion/screens.mjs --part 1/3       a third of the list (three runs side by side)
//   node tools/promotion/screens.mjs --stores         the store set (Google Play 1920x1080, App Store
//                                                     iPhone 6.9" 2868x1320 and 6.3" 2622x1206, iPad 13"
//                                                     2752x2064) into promotion/screens/stores/
//   node tools/promotion/screens.mjs --app-store      the App Store set into promotion/app-store/
//   node tools/promotion/screens.mjs --sheet          only a contact sheet of what is there
//     [--size 2868x1320] [--url http://localhost:2091]
// Real viewport x device pixel ratio, never upscaled.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { createLogger } from '../preview-video/lib/log.mjs'
import { ALL, contactSheet, framesOf, openStudio } from './moments.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const sharp = createRequire(join(ROOT, 'package.json'))('sharp')
const OUT = join(ROOT, 'promotion/screens')
const argv = process.argv.slice(2)
const val = (f, d) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : d }
const log = createLogger('screens')

/** name → [shot, ms, clean]: NN is the place in this list, so new scenes go at its end. */
const LIST = [
  ['wake-up', 'beamin', 1300, true],
  ['brawl', 's-flameWave', 1800],
  ['forge-hammers', 'forge', 1500],
  ['glacier-run', 'slide', 2100],
  ['cart-ride-start', 'r-drill-70', 30],
  ['cart-ride-trestle', 'r-volt-20', 2500],
  ['puzzle-lamps', 'secret', 30],
  ['puzzle-solved', 'secret', 1800],
  ['weapon-capsule', 'capsule', 350],
  ['challenge-door', 'challenge', 400],
  ['crate-golem', 'g-crane', 2200],
  ['blaze-master', 'b-blaze', 800],
  ['volt-master', 'b-volt', 1350],
  ['neon-master', 'b-neon', 1350],
  ['master-shatters', 'shatter', 2300],
  ['vex-roof', 'x-vex', 225],
  ['grand-master-rises', 'gmrise', 4850],
  ['grand-master-prism', 'x-prism', 1350],
  ['grand-master-core', 'x-core', 450],
  ['the-lab', 'lab', 900],
  ['crimson-giga-shot', 'w-duel', 3106, true],
  ['crimson-face-off', 'w-hound', 1300, true],
  ['crane-drops-golem', 'g-crane', 330],
  ['ice-golem', 'f-icegolem', 1350],
  ['bulwark', 'f-bulwark', 675],
  ['ice-slide', 'slide-top', 100, true],
  ['vex-ship', 'v-drop', 1250],
  ['grand-master-arm-off', 'gm-arms', 1000],
  ['scrapper', 'b-scrapper', 800],
  ['frost-master', 'b-frost', 450],
  ['gale-master', 'b-gale', 900],
  ['magnet-master', 'b-magnet', 900],
  ['tide-master', 'b-tide', 900],
  ['drill-master', 'b-drill', 1000],
  ['rotor-master', 'b-rotor', 1200],
  ['steel-hound', 'm-blaze', 1350],
  ['icebreaker-brute', 'm-cryo', 1350],
  ['arc-spider', 'm-volt', 1350],
  ['burrow-wyrm', 'm-drill', 450],
  ['puffer-matriarch', 'm-tide', 675],
  ['glitch-stalker', 'm-neon', 1400],
  ['saw-gyro', 'm-rotor', 1125],
  ['sentinel-prototype', 'm-fortress', 675],
  ['overload-shot', 'overload', 1200],
  ['grand-master-overload', 'gm-kill', 3432],
  ['weapon-drone-swarm', 's-droneSwarm', 600],
  ['weapon-bubble-lance', 's-bubbleLance', 200],
  ['weapon-magnet-pull', 's-magnetPull', 200],
  ['sky-ride', 'r-rotor-50', 375]
]
// The best eight for a store page, in the order to upload them.
const STORE = ['blaze-master', 'crimson-giga-shot', 'ice-golem', 'arc-spider', 'sky-ride', 'grand-master-arm-off', 'brawl', 'vex-ship']
const SIZES = [[1920, 1080, 2], [2868, 1320, 3], [2752, 2064, 2], [2622, 1206, 3]].map(([w, h, dpr]) => ({ w, h, dpr }))
const nn = (id) => `${String(LIST.findIndex((q) => q[0] === id) + 1).padStart(2, '0')}-${id}`

if (argv.includes('--sheet')) {
  const frames = LIST.filter(([id]) => existsSync(join(OUT, `${nn(id)}.jpg`))).map(([id], i) => ({ ms: i + 1, png: readFileSync(join(OUT, `${nn(id)}.jpg`)) }))
  await contactSheet(frames, resolve(val('--out', join(ROOT, 'preview-videos/screens.jpg'))), { cols: 5, width: 480 })
  process.exit(0)
}

const stores = argv.includes('--stores')
const apple = argv.includes('--app-store')
const only = val('--only')?.split(',')
const [part, parts] = (val('--part', '1/1')).split('/').map(Number)
const size = val('--size')
let jobs = LIST
if (stores || apple) jobs = STORE.map((id) => LIST.find((q) => q[0] === id))
if (only) jobs = jobs.filter(([id]) => only.includes(id))
const sizes = (stores ? SIZES : apple ? SIZES.slice(1) : SIZES.slice(0, 1)).filter((v) => !size || `${v.w}x${v.h}` === size)
jobs = jobs.flatMap((j) => sizes.map((v) => [j, v])).filter((_, i) => i % parts === part - 1)

const save = async (id, png) => {
  mkdirSync(OUT, { recursive: true })
  const img = sharp(png)
  writeFileSync(join(OUT, `${nn(id)}.jpg`), await img.clone().jpeg({ quality: 82, mozjpeg: true, chromaSubsampling: '4:4:4' }).toBuffer())
  writeFileSync(join(OUT, `${nn(id)}.webp`), await img.clone().webp({ quality: 80, effort: 6 }).toBuffer())
}

// --take vex-roof=<frame.png>,…: frames picked from a moments.mjs run (1920x1080, whole).
if (val('--take')) {
  for (const t of val('--take').split(',')) {
    const [id, file] = [t.slice(0, t.indexOf('=')), t.slice(t.indexOf('=') + 1)]
    if (!LIST.some((q) => q[0] === id)) throw new Error(`no scene ${id}`)
    const { width, height } = await sharp(file).metadata()
    if (width !== 1920 || height !== 1080) throw new Error(`${file}: ${width}x${height}`)
    await save(id, readFileSync(file))
    log.ok(`${id} from ${file}`)
  }
  process.exit(0)
}

const studio = await openStudio(log, val('--url'))
let failed = 0
try {
  for (const [[id, shot, ms, clean], v] of jobs) {
    try {
      const [f] = await framesOf({ ...studio, shot: ALL[shot], times: [ms], size: v, clean: !!clean, log })
      if (stores || apple) {
        const dir = apple ? join(ROOT, 'promotion/app-store') : join(OUT, 'stores')
        mkdirSync(dir, { recursive: true })
        const n = String(STORE.indexOf(id) + 1).padStart(2, '0')
        // App Store Connect refuses an alpha channel.
        const png = await sharp(f.png).removeAlpha().png({ compressionLevel: 9 }).toBuffer()
        writeFileSync(join(dir, `${n}-${id}-${v.w}x${v.h}.png`), png)
      } else {
        await save(id, f.png)
      }
      log.ok(`${id} ${v.w}x${v.h}`)
    } catch (e) { failed++; log.error(`${id}: ${e.message}`) }
  }
} finally { await studio.close() }
process.exit(failed ? 1 : 0)
