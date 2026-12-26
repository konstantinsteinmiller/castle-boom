// The ink on a light build's bare walls (world/wallInk.ts): every wall has its
// lines, for next to no triangles, in one mesh a room, and on a weak device
// only above 20 fps.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Mesh, Texture, type BufferGeometry, type Object3D } from 'three'

vi.mock('@/game/world/textures', async (orig) => ({ ...(await orig<object>()), levelAtlas: () => new Texture() }))

import { setLiteDecor } from '@/game/engine/sceneTier'
import { __resetOutlineWatch, armOutlineWatch, levelInkFits, sampleOutlineFrame } from '@/game/engine/outlineWatch'
import { levelInk, outlineMat, setLevelInkVisible, setOutlinesVisible } from '@/game/models/toon'
import { buildClimbLevel } from '@/game/world/climbMesh'
import { buildLevel } from '@/game/world/levelMesh'
import { generateMap } from '@/game/world/levelGen'
import { generateWakeUpCall } from '@/game/world/stages/tutorial'
import { THEMES } from '@/game/world/themes'
import { INK_LINE, INK_PROUD, INK_TOP, wallInk, type InkWall } from '@/game/world/wallInk'
import * as profile from '@/use/deviceProfile'

const inks = (o: Object3D): Mesh[] => {
  const out: Mesh[] = []
  o.traverse((m) => { if (m instanceof Mesh && m.name === 'wallInk') out.push(m) })
  return out
}
const tris = (g: BufferGeometry): number => g.index!.count / 3

afterEach(() => {
  setLiteDecor(null)
  setLevelInkVisible(true)
  setOutlinesVisible(true)
  __resetOutlineWatch()
  vi.restoreAllMocks()
})

/** A closed room of n×n cells, 3 m each, walls 4 m high, wound as the levels wind them. */
const room = (n: number, owner = 0): InkWall[] => {
  const S = n * 3
  const out: InkWall[] = []
  const w = (ax: number, az: number, bx: number, bz: number, nx: number, nz: number) => out.push({ owner, ax, az, bx, bz, nx, nz, low: 0, top: 4, foot: 0 })
  for (let i = 0; i < n; i++) {
    w(i * 3, 0, i * 3 + 3, 0, 0, 1)
    w(i * 3 + 3, S, i * 3, S, 0, -1)
    w(0, i * 3 + 3, 0, i * 3, 1, 0)
    w(S, i * 3, S, i * 3 + 3, -1, 0)
  }
  return out
}

describe('the ink on bare walls', () => {
  it('a square room: one line a side at top and foot however long, two down each corner', () => {
    for (const n of [1, 4]) expect(tris(wallInk(room(n), () => true).get(0)!)).toBe((4 * 2 + 4 * 2) * 2)
  })

  it('lies on the wall\'s own face, faces the room and stays within the wall', () => {
    const g = wallInk(room(2), () => true).get(0)!
    const p = g.getAttribute('position')
    for (let i = 0; i < p.count; i += 4) {
      const [a, b, c] = [i, i + 1, i + 2].map(k => [p.getX(k), p.getY(k), p.getZ(k)] as const)
      const u = b!.map((v, k) => v - a![k]!)
      const v = c!.map((q, k) => q - a![k]!)
      const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!]
      // toward the middle of the room (3, 2, 3)
      expect(n[0]! * (3 - a![0]) + n[2]! * (3 - a![2])).toBeGreaterThan(0)
      // (its own wall's distance: in a corner it starts on the next wall)
      const off = Math.abs(n[0]!) > Math.abs(n[2]!) ? Math.min(a![0], 6 - a![0]) : Math.min(a![2], 6 - a![2])
      expect(off).toBeCloseTo(INK_PROUD, 4)
    }
    g.computeBoundingBox()
    expect(g.boundingBox!.min.y).toBe(0)
    expect(g.boundingBox!.max.y).toBeCloseTo(4)
    expect(INK_TOP).toBeGreaterThan(INK_LINE)
  })

  it('a light tutorial: every room has it, for a sliver of what the trim costs; a full one has its trim instead', async () => {
    setLiteDecor(true)
    const lite = await buildClimbLevel(generateWakeUpCall(1), THEMES.scrapyard)
    const lines = lite.rooms.map(r => inks(r))
    expect(lines.filter(l => l.length > 1)).toEqual([])
    expect(lines.filter(l => l.length === 1).length).toBeGreaterThan(lite.rooms.length * 0.8)
    expect(tris(lines[0]![0]!.geometry)).toBeLessThan(400)
    setLiteDecor(false)
    const full = await buildClimbLevel(generateWakeUpCall(1), THEMES.scrapyard)
    // (But for the round hall, which has lines alone on every device)
    expect(full.rooms.flatMap((r, i) => (inks(r).length ? [i] : []))).toEqual([2])
  })

  it('a room built later has the same lines as one built at once', async () => {
    setLiteDecor(true)
    const all = await buildClimbLevel(generateWakeUpCall(1), THEMES.scrapyard)
    const staged = await buildClimbLevel(generateWakeUpCall(1), THEMES.scrapyard, undefined, undefined, new Set([0]))
    await staged.fill!([1, 2, 3])
    for (const r of [0, 1, 2, 3]) {
      const [a, b] = [all, staged].map(l => inks(l.rooms[r]!)[0]?.geometry.getAttribute('position').array)
      expect(b).toEqual(a)
    }
  })

  it('the plain levels have it too', async () => {
    setLiteDecor(true)
    const lv = await buildLevel(generateMap({ seed: 3, rooms: 5, boss: false }), THEMES.scrapyard)
    expect(lv.rooms.every(r => inks(r).length === 1)).toBe(true)
  })
})

describe('on a weak device', () => {
  const play = (fps: number): void => {
    vi.spyOn(profile, 'deviceClass').mockReturnValue('weak')
    __resetOutlineWatch()
    armOutlineWatch()
    for (let t = 0; t < 3100; t += 1000 / fps) sampleOutlineFrame(1000 / fps)
  }
  it('the lines stay above 20 fps', () => {
    play(24)
    expect(levelInk().visible).toBe(true)
  })
  it('and go at less, while the machines keep theirs down to 15', () => {
    play(18)
    expect(levelInk().visible).toBe(false)
    expect(outlineMat(0.0123).visible).toBe(true)
  })
  it('exactly 20 is not above it', () => {
    expect(levelInkFits([50, 50, 50])).toBe(false)
    expect(levelInkFits([49, 49, 49])).toBe(true)
  })
  it('is drawn over its wall whichever of the two comes first', () => {
    expect(levelInk().depthWrite).toBe(true)
    expect(levelInk().polygonOffset).toBe(true)
    expect(levelInk().polygonOffsetUnits).toBeLessThan(0)
  })
  it('no outlines at all means no ink either', () => {
    setOutlinesVisible(false)
    expect(levelInk().visible).toBe(false)
    setLevelInkVisible(true)
    expect(levelInk().visible).toBe(false)
    setOutlinesVisible(true)
    expect(levelInk().visible).toBe(true)
  })
})
