// @vitest-environment jsdom
// Every cue the game calls ships a recording of its own, every cue has five
// designs in the sound lab, and the pieces of music hold what their loop needs.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { RECIPES } from '@/game/audio/synth'
import { LEAD_S, LOOP_S } from '@/game/audio/music'
// @ts-expect-error a build tool, plain JavaScript
import { CUES } from '../../tools/sound-lab/designs.mjs'
// @ts-expect-error a build tool, plain JavaScript
import { ADVICE } from '../../tools/sound-lab/advice.mjs'

const cues = Object.keys(RECIPES).sort()
const lab = CUES as { id: string; loud: number; make: () => { name: string }[] }[]
const file = (id: string) => `public/audio/sfx/${id}.mp3`

/** Length of an mp3 by its frames (MPEG-1 layer III, as the renderers write it). */
const seconds = (path: string): number => {
  const b = readFileSync(path)
  let i = b.toString('latin1', 0, 3) === 'ID3' ? 10 + ((b[6]! << 21) | (b[7]! << 14) | (b[8]! << 7) | b[9]!) : 0
  const RATES = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
  const HZ = [44100, 48000, 32000]
  let t = 0
  while (i + 4 < b.length && b[i] === 0xff && (b[i + 1]! & 0xe0) === 0xe0) {
    const kbps = RATES[b[i + 2]! >> 4]!
    const hz = HZ[(b[i + 2]! >> 2) & 3]!
    i += Math.floor(144000 * kbps / hz) + ((b[i + 2]! >> 1) & 1)
    t += 1152 / hz
  }
  return t
}

describe('the effects', () => {
  it('every cue has its own file, and no file is left over', () => {
    for (const c of cues) expect(existsSync(file(c)), c).toBe(true)
    expect(readdirSync('public/audio/sfx').map(f => f.replace(/\.mp3$/, '')).sort()).toEqual(cues)
    expect(new Set(cues.map(c => createHash('sha1').update(readFileSync(file(c))).digest('hex'))).size).toBe(cues.length)
  })

  it('the sound lab offers five named designs for each', () => {
    expect(lab.map(c => c.id).sort()).toEqual(cues)
    for (const c of lab) {
      expect(new Set(c.make().map(v => v.name)).size, c.id).toBe(5)
      expect(ADVICE.sfx[c.id], c.id).toBeGreaterThanOrEqual(0)
    }
  })

  it('the balance: menus under stones, stones under blows, blows under the falling castle', () => {
    const loud = Object.fromEntries(lab.map(c => [c.id, c.loud]))
    expect(loud.uiClick).toBeLessThan(loud.brickFall!)
    expect(loud.brickFall).toBeLessThan(loud.wallHit!)
    expect(loud.wallHit).toBeLessThan(loud.bigFall!)
  })

  it('they are small: all of them in less than half a megabyte', () => {
    expect(cues.reduce((n, c) => n + statSync(file(c)).size, 0)).toBeLessThan(450_000)
  })
})

describe('the music', () => {
  it('both pieces hold a minute and a margin on either side', () => {
    for (const id of ['play', 'boss']) {
      const s = seconds(`public/audio/music/${id}.mp3`)
      expect(s, id).toBeGreaterThanOrEqual(LOOP_S + 2 * LEAD_S)
      expect(s, id).toBeLessThan(LOOP_S + 2 * LEAD_S + 0.12)
    }
  })
  it('the closing pieces are short', () => {
    for (const id of ['victory', 'defeat']) expect(seconds(`public/audio/music/${id}.mp3`)).toBeLessThan(11)
  })
})
