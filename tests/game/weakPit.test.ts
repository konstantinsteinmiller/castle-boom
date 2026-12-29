// @vitest-environment jsdom
// #perf-Analysis round three (2026-12-20): the cliff hall's spike pit on a
// weak device. 216 bevelled spikes with lit tips were 77 k triangles with
// their outline; a weak device gets four plain spikes a cell.
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), levelAtlas: () => new Texture() }
})
import { Mesh, type BufferGeometry } from 'three'
import { generateWakeUpCall } from '@/game/world/stages/tutorial'
import { buildClimbLevel } from '@/game/world/climbMesh'
import { THEMES } from '@/game/world/themes'
import { setDeviceTier } from '@/game/engine/sceneTier'

const tris = (g: BufferGeometry): number => (g.index ? g.index.count : g.getAttribute('position').count) / 3

const levelTris = async (): Promise<number> => {
  const lv = await buildClimbLevel(generateWakeUpCall(1), THEMES.scrapyard)
  const seen = new Set<BufferGeometry>()
  let n = 0
  lv.root.traverse(o => {
    if (!(o instanceof Mesh) || seen.has(o.geometry)) return
    seen.add(o.geometry)
    n += tris(o.geometry)
  })
  return n
}

describe('the spike pit on a weak device', () => {
  it('four spikes a cell for nine; and no device pays much for a spike', async () => {
    setDeviceTier('strong')
    const full = await levelTris()
    setDeviceTier('weak')
    const weak = await levelTris()
    setDeviceTier(null)
    // 24 pit cells: 9 spikes of four faces and 4 of three, each with a tip of as
    // many. (Round ones were 80 each: 35,000 triangles more, the owner's cliff
    // hall at 270,000 a frame, 2026-12-26)
    expect(full - weak).toBe(24 * (9 * (4 + 4) - 4 * (3 + 3)))
  })
})

describe('the hidden way\'s tower (2.6.4 playtests)', () => {
  it('has its holds but no up-chevrons; a taught kick shaft keeps them', async () => {
    const { kickShaftParts } = await import('@/game/world/climbMesh')
    const t = generateWakeUpCall(1).terrain!
    const secret = t.ladders.find(L => L.secret)!
    expect(secret).toBeTruthy()
    const taught = { ...secret, secret: false }
    const a = kickShaftParts(secret, THEMES.scrapyard)
    const b = kickShaftParts(taught, THEMES.scrapyard)
    expect(a.toon.length).toBe(b.toon.length)
    expect(a.glow.length).toBeLessThan(b.glow.length)
    expect(t.ladders.filter(L => L.secret)).toHaveLength(1)
  })
})
