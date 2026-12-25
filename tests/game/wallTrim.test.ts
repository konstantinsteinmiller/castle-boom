// @vitest-environment jsdom
// A light build's share of the wall decoration (world/wallTrim.ts) and who
// keeps it (engine/trimWatch.ts): about 40 %, outlined, above 25 fps.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Mesh, Texture, type BufferGeometry, type Object3D } from 'three'

vi.mock('@/game/world/textures', async (orig) => ({ ...(await orig<object>()), levelAtlas: () => new Texture() }))

import { setLiteDecor } from '@/game/engine/sceneTier'
import { __resetTrimWatch, noteTrimStart, noteTrimWindow, trimFits, trimWatchOpen } from '@/game/engine/trimWatch'
import { __resetQualityLadder, ladderPlaying, sampleLadderFrame } from '@/game/engine/qualityLadder'
import { __resetOutlineWatch, armOutlineWatch, sampleOutlineFrame } from '@/game/engine/outlineWatch'
import { setLevelInkVisible, setOutlinesVisible } from '@/game/models/toon'
import { buildClimbLevel } from '@/game/world/climbMesh'
import { buildLevel } from '@/game/world/levelMesh'
import { generateMap } from '@/game/world/levelGen'
import { planDecor } from '@/game/world/decor'
import { generateStage } from '@/game/world/stages'
import { generateWakeUpCall } from '@/game/world/stages/tutorial'
import { THEMES } from '@/game/world/themes'
import { trimPick, wallTrim } from '@/game/world/wallTrim'
import type { InkWall } from '@/game/world/wallInk'
import type { SectorId } from '@/game/data/sectors'
import * as profile from '@/use/deviceProfile'

afterEach(() => {
  setLiteDecor(null)
  localStorage.clear()
  __resetTrimWatch()
  __resetOutlineWatch()
  __resetQualityLadder()
  setLevelInkVisible(true)
  setOutlinesVisible(true)
  vi.restoreAllMocks()
})

const drawn = (g: BufferGeometry): number => Math.min(g.drawRange.count, g.index ? g.index.count : g.getAttribute('position').count) / 3
const trisOf = (o: Object3D): number => {
  let n = 0
  o.traverse((m) => { if (m instanceof Mesh) n += drawn(m.geometry as BufferGeometry) })
  return n
}
const meshesOf = (o: Object3D): Mesh[] => {
  const out: Mesh[] = []
  o.traverse((m) => { if (m instanceof Mesh) out.push(m) })
  return out
}

/** A closed room of n×n cells, 3 m each, walls 4 m high. */
const room = (n: number): InkWall[] => {
  const S = n * 3
  const out: InkWall[] = []
  const w = (ax: number, az: number, bx: number, bz: number, nx: number, nz: number) => out.push({ owner: 0, ax, az, bx, bz, nx, nz, low: 0, top: 4, foot: 0 })
  for (let i = 0; i < n; i++) {
    w(i * 3, 0, i * 3 + 3, 0, 0, 1)
    w(i * 3 + 3, S, i * 3, S, 0, -1)
    w(0, i * 3 + 3, 0, i * 3, 1, 0)
    w(S, i * 3, S, i * 3 + 3, -1, 0)
  }
  return out
}

describe('the trim of a light build', () => {
  it('two in five, evenly spread, the first one always', () => {
    const picks = Array.from({ length: 50 }, (_, n) => trimPick(n))
    expect(picks[0]).toBe(true)
    expect(picks.filter(Boolean).length).toBe(20)
    expect(picks.join().includes('false,false,false')).toBe(false)
  })

  it('a square room: one cap a side however long, a post in each corner, all on its walls', () => {
    for (const n of [1, 5]) {
      const parts = wallTrim(room(n), () => true, { trim: '#fff', pilaster: '#888' }).get(0)!
      expect(parts.length).toBe(4 + 4 * 2)
      for (const g of parts) {
        g.computeBoundingBox()
        const b = g.boundingBox!
        const [x, z] = [(b.min.x + b.max.x) / 2, (b.min.z + b.max.z) / 2]
        expect(Math.min(Math.abs(x), Math.abs(x - n * 3), Math.abs(z), Math.abs(z - n * 3))).toBeLessThan(0.02)
        expect(b.min.x).toBeGreaterThan(-0.4)
        expect(b.max.x).toBeLessThan(n * 3 + 0.4)
      }
    }
  })

  it('costs a fraction of the full trim, and hides without a rebuild, in rooms built later too', async () => {
    const make = () => generateWakeUpCall(1)
    setLiteDecor(false)
    const full = trisOf((await buildClimbLevel(make(), THEMES.scrapyard)).root)
    setLiteDecor(true)
    const lv = await buildClimbLevel(make(), THEMES.scrapyard)
    const shown = trisOf(lv.root)
    lv.showTrim!(false)
    const bare = trisOf(lv.root)
    // eslint-disable-next-line no-console
    if (process.env.TRIM_LOG) console.log({ full, shown, bare })
    expect(shown).toBeGreaterThan(bare)
    expect(shown - bare).toBeLessThan((full - bare) * 0.4)
    lv.showTrim!(true)
    expect(trisOf(lv.root)).toBe(shown)

    const staged = await buildClimbLevel(make(), THEMES.scrapyard, undefined, undefined, new Set([0]))
    staged.showTrim!(false)
    await staged.fill!([...staged.pending!])
    expect(trisOf(staged.root)).toBe(bare)
    staged.showTrim!(true)
    expect(trisOf(staged.root)).toBe(shown)
  })

  it('has its cartoon outline: every room mesh with trim is drawn by its hull too', async () => {
    setLiteDecor(true)
    const lv = await buildClimbLevel(generateWakeUpCall(1), THEMES.scrapyard)
    const hulls = meshesOf(lv.rooms[0]!).filter(m => m.renderOrder === -1)
    expect(hulls.length).toBe(1)
    expect(meshesOf(lv.rooms[0]!).filter(m => m.geometry === hulls[0]!.geometry).length).toBe(2)
  })

  it('a full build has no trim to hide; the plain levels have it as well', async () => {
    setLiteDecor(false)
    expect((await buildClimbLevel(generateWakeUpCall(1), THEMES.scrapyard)).showTrim).toBeUndefined()
    setLiteDecor(true)
    const lv = await buildLevel(generateMap({ seed: 3, rooms: 5, boss: false }), THEMES.scrapyard)
    const shown = trisOf(lv.root)
    lv.showTrim!(false)
    expect(trisOf(lv.root)).toBeLessThan(shown)
  })

  it('two in five of the wall props, none on the floor, and a shot one leaves the mesh', async () => {
    let all = 0
    let some = 0
    for (const s of ['blaze', 'volt', 'neon', 'tide', 'fortress'] as SectorId[]) {
      setLiteDecor(false)
      const wall = planDecor(generateStage(s, 7), s).props.filter(p => p.face)
      setLiteDecor(true)
      const map = generateStage(s, 7)
      const lite = planDecor(map, s).props
      expect(lite.every(p => p.face)).toBe(true)
      all += wall.length
      some += lite.length
      const lv = await buildClimbLevel(map, THEMES[s])
      const sunk = (): number => {
        let c = 0
        for (const m of new Set(meshesOf(lv.root).map(o => o.geometry as BufferGeometry))) {
          const p = m.getAttribute('position')
          for (let i = 0; i < p.count; i++) if (p.getY(i) === -500) c++
        }
        return c
      }
      expect(sunk()).toBe(0)
      const p = lite[0]!
      lv.breakDecor!(0)
      expect(sunk()).toBeGreaterThan(20)
      // What went stood where the prop hangs: nothing is left there but the wall.
      let near = 0
      for (const m of new Set(meshesOf(lv.root).filter(o => o.renderOrder === -1).map(o => o.geometry as BufferGeometry))) {
        const q = m.getAttribute('position')
        for (let i = 0; i < q.count; i++) if (Math.hypot(q.getX(i) - p.x, q.getY(i) - p.y, q.getZ(i) - p.z) < 0.35) near++
      }
      expect(near).toBe(0)
    }
    expect(some / all).toBeGreaterThan(0.35)
    expect(some / all).toBeLessThan(0.55)
  }, 60_000)
})

describe('who keeps it', () => {
  it('above 25 fps, not at 25', () => {
    noteTrimStart(25.1)
    expect(trimFits()).toBe(true)
    noteTrimStart(25)
    expect(trimFits()).toBe(false)
  })

  it('one slow window is a busy room, two in a row are a slow device; remembered for a week', () => {
    noteTrimWindow(20); noteTrimWindow(40); noteTrimWindow(20)
    expect(trimFits()).toBe(true)
    noteTrimWindow(24)
    expect(trimFits()).toBe(false)
    __resetTrimWatch()
    expect(trimFits()).toBe(false)
    expect(trimWatchOpen()).toBe(false)
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 8 * 24 * 3600 * 1000)
    __resetTrimWatch()
    expect(trimFits()).toBe(true)
  })

  const land = (fps: number): void => {
    vi.spyOn(profile, 'deviceClass').mockReturnValue('weak')
    __resetOutlineWatch()
    armOutlineWatch()
    for (let t = 0; t < 3100; t += 1000 / fps) sampleOutlineFrame(1000 / fps)
  }
  it('a weak device\'s first seconds decide', () => {
    land(28)
    expect(trimFits()).toBe(true)
    land(23)
    expect(trimFits()).toBe(false)
  })

  it('and the windows of play go on deciding on a light build', () => {
    const play = (): void => {
      __resetQualityLadder()
      ladderPlaying(true)
      for (let t = 0; t < 40_000; t += 50) sampleLadderFrame(50)
    }
    vi.spyOn(profile, 'deviceClass').mockReturnValue('weak')
    setLiteDecor(true)
    play()
    expect(trimFits()).toBe(false)
  })
})
