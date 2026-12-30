// The songs and recipes a recording was made from (`tools/audio-record.mjs`): their
// code without comments and spaces, so a test can tell when they have changed since.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s+/g, '')
export const sourceHash = (root) => {
  const songs = code(readFileSync(join(root, 'src/game/audio/songs.ts'), 'utf8'))
  const synth = readFileSync(join(root, 'src/game/audio/synth.ts'), 'utf8')
  const part = (from, to) => { const a = synth.indexOf(from); return code(synth.slice(a, synth.indexOf(to, a))) }
  return createHash('sha1')
    .update(songs)
    .update(part('const tone = ', 'interface NoiseOpts'))
    .update(part('const burst = ', '// Voice limiting'))
    .update(part('export const RECIPES', '// ─── Drop-in SFX files'))
    .digest('hex').slice(0, 12)
}
