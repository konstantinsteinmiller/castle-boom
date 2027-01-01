import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import sharp from 'sharp'
import { SIZES, TITLE, titleBox } from '../../tools/promotion/castle-covers.mjs'

/** The covers the portals get (roadmap #120): every size in its formats, and the title never where CrazyGames lays its badges. */
const ROOT = resolve(__dirname, '../..')
interface Size { w: number; h: number; from: string; bare: string[]; logo: string[] }
const files = (SIZES as Size[]).flatMap((s) => [
  ...s.bare.map((f) => ({ ...s, f, name: `${s.w}x${s.h}.${f}` })),
  ...s.logo.map((f) => ({ ...s, f, name: `${s.w}x${s.h}-logo.${f}` }))
])

describe('the cover images', () => {
  it('nineteen files: eleven sizes, bare only where a portal wants it bare', () => {
    expect(files).toHaveLength(19)
    expect(new Set((SIZES as Size[]).map((s) => `${s.w}x${s.h}`)).size).toBe(11)
  })

  it.each(files)('$name: exact pixels, its own format, under 1 MB', async ({ name, w, h, f }) => {
    const file = resolve(ROOT, 'promotion', name)
    expect(existsSync(file)).toBe(true)
    const m = await sharp(readFileSync(file)).metadata()
    expect([m.width, m.height, m.format]).toEqual([w, h, f === 'jpg' ? 'jpeg' : f])
    expect(statSync(file).size).toBeLessThan(1024 * 1024)
  })

  it('the title keeps out of the top-left quarter and off the edges, in every size of every scene', async () => {
    for (const scene of Object.keys(TITLE)) {
      for (const s of SIZES as Size[]) {
        if (!(TITLE as Record<string, Record<string, unknown>>)[scene]![s.from]) continue
        const b = await titleBox(scene, s.from, s.w, s.h)
        expect(b.top, `${scene} ${s.w}x${s.h}`).toBeGreaterThan(s.h / 2)
        expect(b.left).toBeGreaterThanOrEqual(0)
        expect(b.left + b.width).toBeLessThanOrEqual(s.w)
        expect(b.top + b.height).toBeLessThanOrEqual(s.h)
      }
    }
  })
})
