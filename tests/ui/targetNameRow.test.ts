// "Lv. -1" (3.0.2, tutorial): the spy cams' eyes hung under the level track, in
// the very row of the locked machine's name, and the first one sat right before
// its number. Upright, the track's own line ran through it the same way.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (f: string) => readFileSync(`src/components/hud/${f}.vue`, 'utf8').replace(/\r\n/g, '\n')

describe('nothing shares the row of the locked machine\'s name', () => {
  it('the spy cams\' eyes stand on the level track, not under it', () => {
    const src = read('LevelProgress')
    const cams = src.match(/\n\.cams\n((?: {2}.*\n)+)/)?.[1] ?? ''
    expect(cams).toContain('display: flex')
    expect(cams).not.toMatch(/position:|top:|margin-top/)
  })

  it('the name steps down under the track, wide, upright and on a phone held sideways', () => {
    const src = read('TargetFrame')
    const upright = src.slice(src.lastIndexOf('@media (max-aspect-ratio: 1/1)'))
    expect(src.match(/\.target\.under-track\n/g)?.length).toBe(3)
    // There the compass itself stands where the name used to be: it goes under it, track or none
    const sideways = src.slice(src.indexOf('@media (min-aspect-ratio: 1/1) and (max-width: 1100px)'))
    expect(sideways).toMatch(/^.*\n {2}\.target\n {4}top: calc\(.*clamp\(36px, 8vmin, 48px\)/)
    expect(upright).toContain('.target.under-track')
  })
})
