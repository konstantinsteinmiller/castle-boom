#!/usr/bin/env node
// ─── The painted pictures of the interface ───────────────────────────────────
//
// node tools/art-desk/ui-kit.mjs [--only id,id…] [--list]
//
// Paints the icon sheets and the loading picture on the Art Desk's own Gemini window (its profile, usage ledger and spacing) into
// art-sheets/ui/<id>.png. The style comes from the Guild Enamel sheets in art-sheets/ui/refs (Battlecross's, the same kit as
// src/assets/guild). `tools/ui-kit/cut.py` cuts the sheets into src/assets/icons and public/images/ui. Delete a sheet to have it painted again.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadConfig } from './config.mjs'
import { Gemini } from './gemini.mjs'
import { ledger } from './usage.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const args = process.argv.slice(2)
const at = args.indexOf('--only')
const only = at < 0 ? null : args[at + 1].split(',')
const OUT = join(ROOT, 'art-sheets/ui'), REF = join(OUT, 'refs')
mkdirSync(OUT, { recursive: true })
const KIT = join(REF, 'guild-kit.png'), FRAMES = join(REF, 'guild-frames.png'), GLYPHS = join(REF, 'glyphs2.png')

const STYLE = `STYLE: exactly the hand-painted style of the attached sheets: chunky, sculpted things with bevelled planes and real
thickness, warm gold, faceted enamel in royal blue and crimson, cream ivory, worn iron, warm timber; light from above, warm brown shadow edges, matte, a
thin dark brown edge. No thick black cartoon outline, no gloss, no neon, no machines, nothing modern.`
const BARE = `Each icon is a loose cut-out figure lying directly on the background, seen from the front, simple, bold and readable when shown very small. All
have the same optical size, each centred in its own equal cell and filling most of it, with a clear gap to its neighbours; none touches another or the
picture's edge. NO button, NO tile, NO plate, NO frame and NO ground behind or around any icon, no grid lines, no drop shadow, no letters, no numbers, no
captions. Fire, sparks and smoke are solid painted shapes with a clear edge, never a soft glow. The background is one flat, pure magenta (#FF00FF) everywhere,
also inside open rings; no magenta or pink inside the icons.`
const one = (s) => s.replace(/\s*\n\s*/g, ' ')
const p = (t, refs, extra = BARE) => ({ refs, prompt: `${one(t)}\n\n${one(extra)}\n\n${one(STYLE)}\n\nOne 16:9 landscape image, no watermark.` })

const JOBS = {
  upgrades: p(`Paint an icon sheet of exactly six icons for the workshop of a medieval castle siege game, in a strict grid of three columns and two rows. The first attached
sheet shows finished icons of the same set. Top row: an open small wooden POWDER KEG with two iron bands, heaped with black gunpowder, a short burning fuse with a crown of
orange sparks; a round black iron CANNONBALL smashing through red brick, a jagged orange and yellow blast behind it and four flying bricks; a short, thick piece of grey stone
CASTLE WALL with three battlements and strong timber beams, a royal blue and gold shield fixed on its front. Bottom row: a brass and leather SPYGLASS, extended, pointing to the upper right;
an open wooden TREASURE CHEST with gold bands overflowing with gold coins; a golden KING'S CROWN with a red lining and a blue gem.`, [GLYPHS, KIT]),
  signs: p(`Paint an icon sheet of exactly twenty icons for a medieval castle siege game, in a strict grid of five columns and four rows. The first attached sheet shows finished icons of
the same set. Row 1: a big enemy CASTLE with three towers, crimson pointed roofs, a dark gate and crimson flags; a small squat round stone FORT with a royal blue flag; an iron CANNON on a wooden
carriage pointing left; the head of a FIRE MAGE in a deep crimson pointed hood, his face in shadow with two glowing amber eyes; one plain round black iron CANNONBALL with a cool highlight.
Row 2: a gold AIMING RING, open in the middle, with four short gold points pointing inwards and a small red gem as centre dot; a cream white FLAG of surrender on a wooden pole; a film
CLAPPERBOARD in dark timber with cream stripes and a cream play triangle; a thick cream CHEVRON pointing down; a five-pointed STAR of dark blue grey stone, empty and unlit. Row 3: a cream ivory POINTING HAND
seen from the back, one finger stretched straight up, a short royal blue cuff with a gold hem; a cream computer MOUSE seen from above, upright, without a cable, both its buttons cream; a pyramid pile
of five black iron CANNONBALLS; a grey stone TOWER breaking in two in the middle, its crimson roof toppling to the right; a black iron CANNONBALL bursting into pieces in a star of blue and white sparks. Row 4: three stacked cream BARS as
a menu sign; a golden HOUSE KEY; a cream CLOUD with a small crimson cross; a bright golden FIREWORK burst with cream and blue sparks; a cream minus sign.`, [GLYPHS, KIT]),
  siegecraft: p(`Paint an icon sheet of exactly six icons for a medieval castle siege game, in a strict grid of three columns and two rows. The first attached sheet shows finished icons of
the same set. Top row: a strong round grey stone BASTION tower with battlements, wooden scaffolding on its left side and a royal blue flag on top; the head of an ICE MAGE in a pale icy blue pointed hood with
a silver hem, his face in shadow with two glowing cyan eyes and three sharp ice crystals growing from the hood; a single small WOODEN SHIELD with a cream dove feather on it, friendly and plain. Bottom row: a single SWORD
standing upright in front of a royal blue shield with a gold rim; two crossed heavy AXES behind a dark iron HELMET with crimson horns, fierce; a short thick iron SWIVEL GUN on a wooden post, its barrel pointing to
the upper right with a small puff of cream smoke at its mouth.`, [GLYPHS, KIT]),
  duel: p(`Paint an icon sheet of exactly three icons for a medieval castle siege game, in a strict grid of three columns and one row. The first attached sheet shows finished icons of the same set. Left: a steel
KNIGHT'S HELMET with a big royal blue plume and gold trim, seen in three quarter view, looking to the RIGHT. Middle: a steel KNIGHT'S HELMET with a big crimson red plume and gold trim, seen in three quarter view, looking to the LEFT.
Right: a duel of two players: two short black iron CANNONS crossed like an X with their mouths up, the left one with a royal blue ribbon bow round its barrel, the right one with a crimson ribbon bow, and a small gold star of sparks
where they cross.`, [GLYPHS, KIT]),
  gags: p(`Paint a sheet of exactly six small comic pictures for a funny medieval castle siege game, in a strict grid of three columns and two rows: what a mean king did to our knight. The first attached sheet shows finished
icons of the same set. Top row: a brown leather BOOT with a big shiny green blob of SPIT running down its toe; a wooden plate with a mouldy green ROAST CHICKEN LEG, a bite taken out, two fat flies above it; a steel KNIGHT'S HELMET with a red
plume and two big grey DONKEY EARS sticking out of it. Bottom row: a cream layered CAKE with a cherry, of which a huge bite is missing, crumbs beside it; an empty open leather PURSE turned inside out with one grey moth flying out of it;
a torn cream LETTER with a red wax heart seal broken in two halves.`, [GLYPHS, KIT]),
  paid: p(`Paint a sheet of exactly six small comic pictures for a funny medieval castle siege game, in a strict grid of three columns and two rows: a mean king gets what he deserves. The LAST attached picture shows THE KING as
he looks in the game: white hair, white bushy eyebrows, a full white beard and moustache, a tan face, a low open gold crown with points and one red gem. Paint him as that same man in every picture, only his head, big and round and funny, in the
painted style of the first attached sheet. Top row: the KING'S head with the sole of a big brown BOOT pressed into his squashed cheek; the KING'S head with an upturned iron cooking POT on it down to his eyebrows, green stew running down into his
white beard; the KING'S head with two big grey DONKEY EARS and a very cross face. Bottom row: the KING'S head with a whole cream CAKE smashed on his face, a cherry on his nose; the KING'S head, crying, stuck in a wooden BARREL, his crown gone and a
grey moth sitting on his bald top; the KING'S head with a bandage round his forehead, a black eye and a broken red heart above him.`, [GLYPHS, join(REF, 'king.png')]),
  harpoon: p(`Paint one single icon for a medieval castle siege game, centred: a heavy iron HARPOON with a broad barbed three-pronged head pointing to the upper right, a thick wooden shaft with two gold bands, and a thick twisted cream
ROPE tied to its lower end that lies in one loose loop. The first attached sheet shows finished icons of the same set.`, [GLYPHS, KIT]),
  dragon: p(`Paint an icon sheet of exactly six icons for a medieval castle siege game, in a strict grid of three columns and two rows. The first attached sheet shows finished icons of the same set. The LAST attached
picture shows OUR DRAGON as he looks in the game: dark crimson scales, a tan plated throat, long grey horns swept back, amber eyes. Top row: the HEAD of that same dragon with a short piece of neck, in profile looking to the right,
mouth a little open with a few white teeth, big bright amber eye, bold and simple; one closed DRAGON EGG standing upright, covered in overlapping crimson scales with golden edges, a thin glowing amber crack across it; a bold burst of DRAGON FIRE
flying to the right, a long tapering flame, white hot at its left tip, then yellow, orange and deep red at its broad ragged right end. Bottom row, three pieces of food for the dragon, all three the same big meat haunch on a bone
but clearly different: a haunch frozen in pale icy blue with sharp ice crystals on it; a haunch of dark grey iron with rivets and an iron band, a few glowing orange seams; a haunch of shining gold with a small star sparkle.`, [GLYPHS, KIT, join(REF, 'dragon.png')]),
  emblem: p(`Paint one single emblem for the logo of a medieval castle siege game, centred, filling nearly the full height of the picture. Upper half: a proud red brick
and grey stone castle keep with three towers, crimson pointed roofs and two golden flags, being struck in its middle tower by a big black iron cannonball in a jagged orange and yellow blast, with a few
flying bricks. Lower half, in front of the castle's foot and a little wider than the castle: one large, broad, completely EMPTY plaque of smooth royal blue enamel in a thick sculpted gold rim with
pointed ends, about twice as wide as high, perfectly flat towards the viewer and level, with nothing at all on its blue face.`, [KIT, GLYPHS],
  `The emblem is a loose cut-out figure lying directly on the background with a clear gap to the picture's edges: no ground, no sky, no scenery, no drop shadow, no letters, no numbers, no captions anywhere. Fire
is a solid painted shape with a clear edge, never a soft glow. The background is one flat, pure magenta (#FF00FF) everywhere; no magenta or pink inside the emblem.`),
  siege: p(`Paint the full-screen loading picture of a medieval castle siege game. Early evening, warm golden light low on the left. In the middle distance, right in the centre of the
picture, a huge proud enemy castle of red brick and grey stone with timber frames, many towers, crimson pointed roofs and crimson flags stands on the far bank of a calm river. In the lower foreground, seen from behind and
cut off by the picture's lower edge, only the battlements of a small stone fort with a royal blue flag at the far left and the back of a big black iron cannon with gold bands in the lower middle, aimed at the castle. Rolling green
hills and dark fir woods left and right, big soft clouds. The upper third is calm sky and the middle has quiet, darker colours, because a title and a bar lie over it. The four corners fall off into deep navy shadow. No people.`,
  [KIT], 'The picture fills the whole image to its edges, with no border. It has no letters, no numbers, no captions, no logo and no interface elements.')
}

if (args.includes('--list')) { for (const k of Object.keys(JOBS)) console.log(existsSync(join(OUT, `${k}.png`)) ? '✔' : ' ', k); process.exit(0) }
const cfg = loadConfig(ROOT), g = cfg.gemini, count = ledger(g.usageFile)
const gemini = new Gemini({ root: ROOT, ...g, log: (l, lvl) => console.log(`  [gemini${lvl ? ' ' + lvl : ''}] ${l}`) })
const todo = Object.entries(JOBS).filter(([k]) => (!only || only.includes(k)) && !existsSync(join(OUT, `${k}.png`)))
console.log(`${todo.length} paintings; used today on this profile: ${count.usedToday()} of ${g.dailyCap}`)
let first = true
for (const [id, j] of todo) {
  if (count.usedToday() >= g.dailyCap) { console.log('daily cap reached: stop'); break }
  if (!first) await new Promise(r => setTimeout(r, (g.gapSeconds + Math.random() * g.jitterSeconds) * 1000))
  first = false
  console.log(`▶ ${id} ${new Date().toLocaleTimeString('en-GB')}`)
  for (let attempt = 0; attempt <= g.retries; attempt++) {
    try {
      const { bytes } = await gemini.paint({ refFile: j.refs[0], styleFiles: j.refs.slice(1), prompt: j.prompt, timeoutMs: g.timeoutSeconds * 1000 })
      count.countGeneration()
      writeFileSync(join(OUT, `${id}.png`), bytes)
      console.log(`✔ ${id} (${(bytes.length / 1024).toFixed(0)} kB)`)
      break
    } catch (e) {
      if (e.counted) count.countGeneration()
      console.log(`✘ ${id} [${e.code}] ${String(e.message).replace(/\s+/g, ' ').slice(0, 400)}`)
      if (['SIGNED_OUT', 'CONSENT', 'QUOTA'].includes(e.code)) process.exit(2)
      if (attempt < g.retries) await new Promise(r => setTimeout(r, 30000))
    }
  }
}
console.log('ALLDONE')
process.exit(0)
