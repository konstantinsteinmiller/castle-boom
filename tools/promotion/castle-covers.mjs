#!/usr/bin/env node
/**
 * Castle Boom's store covers (#120): a scene staged in the engine (`castle-stage.mjs`), painted by Gemini in the Art Desk's window
 * (same profile and allowance ledger), recomposed for each shape and cut into the sizes the portals ask for.
 *
 *   node tools/promotion/castle-covers.mjs paint [scene ...]     the 16:9 masters that are missing
 *   node tools/promotion/castle-covers.mjs shapes <scene> [...]  the other shapes, painted after its 16:9 master
 *   node tools/promotion/castle-covers.mjs cut <scene> [folder]  upscale, cut, logo -> promotion/ (or the folder given)
 *
 * A painting carries NO text (Poki tests better without, YouTube Playables forbids it); the logo is laid on afterwards, never
 * top-left: CrazyGames lays its badges there. To repaint one, move its file out of art-sheets/promotion/painted/.
 */
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const sharp = createRequire(join(ROOT, 'package.json'))('sharp')
const DIR = join(ROOT, 'art-sheets', 'promotion'), PAINTED = join(DIR, 'painted')
const ref = (n) => join(DIR, 'refs', `${n}.png`), plate = (n) => join(DIR, 'plates', `${n}.png`), master = (n, shape) => join(PAINTED, `${n}-${shape}.jpg`)
const tool = (...p) => import(pathToFileURL(join(ROOT, 'tools', ...p)).href)

const KING = 'THE KING: an old man with a big WHITE beard, white moustache and white bushy eyebrows, a gold crown with a red gem, a red robe with gold trim and a broad gold collar.'
const GUNNER = 'THE GUNNER: a stocky young soldier with a gold kettle helmet and a big BLUE plume, thick dark eyebrows, gold breastplate and shoulder plates, a blue scarf and cape, brown leather gloves; he holds a wooden staff with a burning tip to light the cannon.'

const LOOK = `STYLE: a finished, professionally painted key art illustration for a cheerful fantasy action game for all ages: chunky hand-painted 3D cartoon, bold simple angular forms, big heads and hands, crisp edges, rich saturated colours, dramatic warm light with a clear rim light, deep coloured shadows. Clean large shapes, no noise. It must look expensive and hand-made. NO star sparkles, NO lens flares, NO glitter, NO floating ember dots.`
const RULES = `IT MUST WIN A CLICK at 250 pixels wide, in a grid of forty other games, in half a second:
- One moment, read at once. The FACE is the hook: huge, sharp, in full light, with an extreme and funny expression.
- At most two characters. No crowd, no soldiers in the background, no small clutter.
- Strong diagonal, frozen at the most exciting instant. Everything flying points at the focal point.
- The main figure stands clearly off the background in light and dark, not only in colour.
- Three layers: something big, close and cropped in front; the subject; a simple, softer background.
- The TOP-LEFT quarter holds only calm background: no face, no cannon, nothing important. Nothing important within the outer tenth on any side.
- Funny, never cruel: no blood, no wounds.
ABSOLUTELY NO text, letters, numbers, logo, title, watermark, user interface, frame or border anywhere.`

export const SCENES = {
  king: { refs: ['king'], who: [KING], moment: `THE MOMENT: one split second before the cannonball hits. The king stands on the wall of his castle and has just seen it coming: he SCREAMS, mouth wide open, eyes huge and bulging with tiny pupils, eyebrows shooting up, both hands clutching his cheeks, his crown jumping off his head. His head and shoulders are ENORMOUS and fill the right half of the picture, his face right of the middle.
A gigantic black iron cannonball flies at him from the lower left corner, very close to the viewer, cropped by the frame, trailing a thick curl of white smoke and orange fire; his face is lit orange by it. It is about to hit: a hand's width is left between ball and beard.
BACKGROUND: his stone castle in deep teal-green, simple and softer, a tower tilting; calm blue sky at the top left.` },
  /** `king` with what its reviewers missed: who fired, and a castle that breaks. Painted over the first one. */
  'king-castle': { over: 'king', refs: ['king'], who: [KING], change: `Change only these two things:
1. THE CASTLE behind him is bigger and clearly breaks apart: right behind his shoulder a tall tower of green stone with a pointed ORANGE-RED ROOF snaps in the middle in an orange fireball and topples to the right, big bricks and wooden beams burst out of it. It stays softer and a little darker than the king, and nothing of it touches his face or his crown.
2. WHO FIRED: the trail of fire and smoke behind the cannonball leads back to a black iron cannon on a wooden carriage, small in the distance on a green hill in the lower left, its muzzle still smoking and pointing at us. It is small, but its shape is clear.` },
  gunner: { refs: ['gunner'], who: [GUNNER], moment: `THE MOMENT: FIRE! The gunner sets off a gigantic black iron cannon that points almost straight at the viewer. The round black muzzle, as big as his whole body, bursts out of the lower right of the picture and is cropped by the frame, with a blast of orange and yellow fire and thick white smoke rolling round its rim and a black cannonball just leaving it towards us.
The gunner is right behind and beside the barrel, ENORMOUS, leaning over it from the middle of the picture, roaring with joy: a huge open-mouthed grin full of teeth, wild wide eyes, one eyebrow up, his burning staff held to the cannon, blue plume and cape blown back by the blast.
BACKGROUND: behind him a big enemy castle of green stone comes apart, one tower snapped and falling, simple and softer, before a calm deep blue sky at the top left.` },
  clash: { refs: ['king', 'gunner'], who: [GUNNER, KING], moment: `THE MOMENT: gunner against king. In the lower left, very close and cropped by the frame, the gunner beside his huge black iron cannon that has just fired steeply up to the right: his face is turned to us three quarters, roaring with a fierce open-mouthed grin. A streak of fire and white smoke leaves the muzzle and crosses the picture on a diagonal.
At the right a big stone tower of deep green bricks with a red roof, just hit: it snaps in the middle, wooden beams and big bricks burst out in an orange explosion, and the upper half topples towards us. On its battlement, big enough to read his face, the king clings to the edge and SCREAMS, mouth wide open, eyes bulging, crown flying off.
The two faces look at each other across the explosion; both are large. BACKGROUND: calm deep blue sky, empty at the top left, a few big soft clouds low down.` },
  tower: { refs: ['king'], who: [KING], moment: `THE MOMENT: the tower falls. Seen from below, a gigantic castle tower of green stone with an orange pointed roof snaps in two in the middle and topples diagonally out of the picture TOWARDS THE VIEWER, filling the right two thirds of it. A black cannonball has just burst through the break: splintered wooden beams, floor boards and big stone blocks explode outwards on an orange fireball, a few blocks huge and close to the viewer.
The king hangs from the battlement at the tower's top with both hands, legs kicking in the air, his big face turned to us, SCREAMING, mouth wide open, eyes bulging, crown flying off. He is the brightest thing in the picture, big enough that his face reads at once.
BACKGROUND: calm deep blue sky at the top left, the rest of the castle small and soft below.` }
}

const prompt = (s) => `Paint one picture: the cover of a video game about shooting a castle to pieces with a giant cannon. Wide format, 16:9.

THE ATTACHED PICTURES: the first ones show the character(s) as the game's own simple models: take over faces' features, clothes and colours exactly, but paint them as finished key art with far livelier faces. The LAST one is a stiff snapshot out of the game with the place and the things in it: take over the castle's look, colours and the cannon, NOT its composition, its emptiness or its flat light.

${s.who.join('\n')}

${s.moment}

${LOOK}

${RULES}`

const change = (s) => `The attached picture is the finished cover of our game about shooting a castle to pieces with a cannon. Paint it again, 16:9, the same in everything: the king, his face, hands, robe and flying crown, their size and place, the cannonball, the light, the colours, the painting style.

${s.change}

The top-left quarter stays calm blue sky.

${LOOK}

${RULES}`

/** The other shapes: the same picture, composed anew. `like`: the size it is asked and checked against. */
export const SHAPES = {
  '1x1': { like: [1024, 1024], say: 'SQUARE, 1:1. Move closer: the same figures and things, bigger, closer together, so that the faces read at 140 pixels. The top-left quarter stays calm background.' },
  '9x16': { like: [768, 1376], say: 'TALL, 9:16, a phone held upright. Compose it from top to bottom as one tall gesture, the figures filling the whole width. The upper fifth and the lowest tenth are calm.' },
  '2x3': { like: [848, 1264], say: 'TALL, 2:3, a poster. Compose it from top to bottom, the figures filling the whole width, the upper sixth calm.' },
  '4x3': { like: [1200, 896], say: 'CLASSIC, 4:3. Move a little closer, everything important inside the middle 85 % of the height. The top-left quarter stays calm background.' }
}
const reshape = (s, shape) => `The FIRST attached picture is the finished cover of our game. Paint the SAME cover again in another shape: ${SHAPES[shape].say}
The LAST attached picture is only an empty grey sheet that shows the exact shape: your picture has exactly these proportions and fills them to all four edges.

It must be recognised at once as the same picture: same character(s), same faces and expressions, same moment, same things, same colours, same light, same painting style. Do not crop it and do not squeeze it: compose it anew for this shape. Nobody and nothing new is added.

${s.who.join('\n')}

${LOOK}

${RULES}`

const paint = async (jobs) => {
  const { loadConfig } = await tool('art-desk', 'config.mjs'), { Gemini } = await tool('art-desk', 'gemini.mjs'), { ledger } = await tool('art-desk', 'usage.mjs')
  const g = loadConfig(ROOT).gemini, { countGeneration } = ledger(g.usageFile)
  mkdirSync(PAINTED, { recursive: true })
  const painter = new Gemini({ root: ROOT, profileDir: g.profileDir, url: g.url, chrome: g.chrome, chromeArgs: g.chromeArgs, log: (l) => console.log(`    ${l}`) })
  try {
    for (const j of jobs) {
      if (existsSync(j.out)) { console.log(`= ${j.id}: painted already`); continue }
      for (let go = 0; go < 2; go++) {
        console.log(`▶ ${j.id} ${new Date().toTimeString().slice(0, 8)}`)
        try {
          const { bytes } = await painter.paint({ styleFiles: j.files, refFile: null, prompt: j.prompt, timeoutMs: 420_000 })
          countGeneration()
          const { width, height } = await sharp(bytes).metadata()
          await sharp(bytes).jpeg({ quality: 96, chromaSubsampling: '4:4:4' }).toFile(j.out)
          console.log(`✓ ${j.id} ${width}x${height}`)
          break
        } catch (e) { console.log(`✘ ${j.id} [${e.code}] ${e.message}`); if (e.code === 'QUOTA' || e.code === 'SIGNED_OUT') return }
      }
    }
  } finally { await painter.closeWindow().catch(() => {}) }
}

/** What the portals ask for (roadmap #120). `bare`, `logo`: the formats it is written in without and with the logo. */
export const SIZES = [
  { w: 1920, h: 1080, from: '16x9', bare: ['jpg', 'webp'], logo: ['jpg', 'webp'] },
  { w: 800, h: 800, from: '1x1', bare: ['jpg', 'webp'], logo: ['jpg', 'webp'] },
  { w: 1080, h: 1920, from: '9x16', bare: ['jpg'], logo: ['jpg'] },
  { w: 800, h: 1200, from: '2x3', bare: ['webp'], logo: ['webp'] },
  { w: 1360, h: 850, from: '16x9', keep: 'right', bare: [], logo: ['jpg'] },
  { w: 800, h: 450, from: '16x9', bare: [], logo: ['webp'] },
  { w: 400, h: 225, from: '16x9', bare: [], logo: ['jpg'] },
  { w: 512, h: 512, from: '1x1', bare: [], logo: ['jpg'] },
  { w: 628, h: 628, from: '1x1', bare: [], logo: ['jpg'] },
  { w: 512, h: 384, from: '4x3', bare: [], logo: ['jpg'] },
  { w: 512, h: 340, from: '16x9', keep: 'right', bare: [], logo: ['jpg'] }
]

/** Where the title sits: its middle and its width, as shares of the picture. Chosen by eye: off every face, never in the top-left quarter. */
export const TITLE = {
  'king-castle': { '16x9': [0.75, 0.81, 0.29], '1x1': [0.73, 0.83, 0.5], '9x16': [0.67, 0.86, 0.62], '2x3': [0.72, 0.87, 0.54], '4x3': [0.76, 0.8, 0.4] },
  clash: { '16x9': [0.83, 0.82, 0.29], '1x1': [0.73, 0.84, 0.48], '2x3': [0.7, 0.87, 0.54] }
}
const TITLE_ART = join(ROOT, 'tools', 'brand', 'cover-logo.png')
export const titleBox = async (scene, from, w, h) => {
  const [x, y, wide] = TITLE[scene][from], m = await sharp(TITLE_ART).metadata(), width = Math.round(w * wide), height = Math.round(width * m.height / m.width)
  return { left: Math.round(w * x - width / 2), top: Math.round(h * y - height / 2), width, height }
}
const titled = async (png, scene, from, w, h) => {
  const box = await titleBox(scene, from, w, h)
  if (box.left < 0 || box.top < 0 || box.left + box.width > w || box.top + box.height > h) throw new Error(`the title hangs over the edge: ${scene} ${w}x${h}`)
  return sharp(png).composite([{ input: await sharp(TITLE_ART).resize(box.width, box.height, { kernel: 'lanczos3' }).png().toBuffer(), left: box.left, top: box.top }]).png().toBuffer()
}
const cut = async (scene, folder) => {
  const exe = process.env.REALESRGAN ?? join(homedir(), 'tools', 'realesrgan', 'realesrgan-ncnn-vulkan.exe'), big = {}
  mkdirSync(folder, { recursive: true }); mkdirSync(join(DIR, 'x4'), { recursive: true })
  for (const s of SIZES) {
    const src = master(scene, s.from), dest = join(DIR, 'x4', `${scene}-${s.from}.png`)
    if (!existsSync(src)) { console.log(`not painted: ${s.from}`); continue }
    // (A painting comes back 1344 px wide; stretched to 1920 it would be soft.)
    if (!big[s.from] && !(existsSync(dest) && statSync(dest).mtimeMs > statSync(src).mtimeMs)) {
      const run = spawnSync(process.execPath, [join(homedir(), '.claude', 'skills', 'worker-budget', 'budget.mjs'), 'run', '--want', '2', '--', exe, '-i', src, '-o', dest, '-n', 'realesrgan-x4plus-anime', '-s', '4', '-j', '1:2:1'], { stdio: 'ignore' })
      if (run.status !== 0 || !existsSync(dest)) throw new Error(`upscale ${s.from} failed`)
    }
    big[s.from] = dest
    let pipe = sharp(dest).resize(s.w, s.h, { fit: 'cover', position: s.keep ?? 'centre', kernel: 'lanczos3' })
    if (s.w <= 640) pipe = pipe.sharpen({ sigma: 0.6, m1: 0.5, m2: 1.5 })
    const bare = await pipe.png().toBuffer(), logo = await titled(bare, scene, s.from, s.w, s.h)
    for (const [name, png, formats] of [[`${s.w}x${s.h}`, bare, s.bare], [`${s.w}x${s.h}-logo`, logo, s.logo]]) {
      for (const f of formats) writeFileSync(join(folder, `${name}.${f}`), f === 'jpg' ? await sharp(png).jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toBuffer() : await sharp(png).webp({ quality: 90, smartSubsample: true }).toBuffer())
    }
    console.log(`cut ${s.w}x${s.h}`)
  }
}

const [step, ...rest] = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) ? process.argv.slice(2) : []
if (step === 'paint') {
  await paint((rest.length ? rest : Object.keys(SCENES)).map((id) => ({ id, out: master(id, '16x9'), files: SCENES[id].over ? [master(SCENES[id].over, '16x9')] : [...SCENES[id].refs.map(ref), plate(id)], prompt: SCENES[id].over ? change(SCENES[id]) : prompt(SCENES[id]) })))
}
if (step === 'shapes') {
  const [id, ...only] = rest
  const jobs = []
  for (const shape of only.length ? only : Object.keys(SHAPES)) {
    const [w, h] = SHAPES[shape].like, sheet = join(DIR, `sheet-${shape}.png`)
    writeFileSync(sheet, await sharp({ create: { width: w, height: h, channels: 3, background: '#8a8a8a' } }).png().toBuffer())
    jobs.push({ id: `${id} ${shape}`, out: master(id, shape), files: [master(id, '16x9'), sheet], prompt: reshape(SCENES[id], shape) })
  }
  await paint(jobs)
}
if (step === 'cut') await cut(rest[0], resolve(ROOT, rest[1] ?? 'promotion'))
