// Which sculpts a scene waits for (models/bossModels.ts), and that it never
// waits for longer than it must: none where no sculpted boss appears, a cap on
// a slow line, the boss as drawn when the file does not come, and only the
// light file on a weak device.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { bossModelsReady, figuresIn, figuresReady, holoModelsReady, mastersIn, projectionReady } from '@/game/models/bossModels'
import { FIGURE_FACES, FIGURE_SCULPTS, LITE_FIGURES, LITE_SCULPTS, SCULPTS, SMALL_SCULPTS } from '@/game/models/hdFiles'
import { Group, Scene, Vector3, type Mesh } from 'three'
import { GATE_HOLO_H, HOLO_BOB, HOLO_LIFT, PAD_TOP, holoSpot } from '@/game/models/hubHall'
import { GATE_DEPTH, GATE_HALF, HALL_END, POIS } from '@/game/world/hubLayout'
import { VexHologram } from '@/game/fx/vexHologram'
import { hasSmallRig, isHdBoss, useHdRig, useHoloRig, useSmallRig, type BossId } from '@/game/models/bosses'
import { buildMasterHolo } from '@/game/models/hubHolo'
import { figureRig, useFigureRig } from '@/game/models/figureRigs'
import { STEEL_HOUND } from '@/game/sim/miniBoss/steelHound'
import { buildEnemyRig } from '@/game/models/enemies'
import type { Rig } from '@/game/models/kit'
import { setDeviceTier } from '@/game/engine/sceneTier'

const bin = (path: string): ArrayBuffer => {
  const f = readFileSync(path)
  return f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer
}
const answer = (path: string) => ({ ok: true, arrayBuffer: async () => bin(path) }) as Response

afterEach(() => {
  vi.unstubAllGlobals()
  useHdRig('blazeMaster', null)
  setDeviceTier(null)
})

describe('the sculpts a scene waits for', () => {
  it('are its own sector\'s Master, and all of them in the Fortress', () => {
    expect(mastersIn('blaze')).toEqual(['blazeMaster'])
    expect(mastersIn('scrapyard')).toEqual(['scrapper'])
    expect(mastersIn('fortress')).toEqual(expect.arrayContaining(['blazeMaster', 'frostMaster', 'neonMaster']))
  })

  it('every sculpt has a light version for weak devices', () => {
    expect(Object.keys(LITE_SCULPTS).sort()).toEqual(Object.keys(SCULPTS).sort())
  })

  it('nothing is fetched for a mission without a sculpted boss', async () => {
    const f = vi.fn()
    vi.stubGlobal('fetch', f)
    // (Every sector's boss has one by now)
    await bossModelsReady([])
    await bossModelsReady(['nobody' as BossId])
    expect(f).not.toHaveBeenCalled()
  })

  it('a file that never comes holds nobody up, and one that fails leaves the drawn boss', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 }) as Response))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await bossModelsReady(['blazeMaster'])
    expect(isHdBoss('blazeMaster')).toBe(false)
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
    setDeviceTier('weak')
    const t = performance.now()
    await bossModelsReady(['blazeMaster'], 60)
    expect(performance.now() - t).toBeLessThan(1500)
    expect(isHdBoss('blazeMaster')).toBe(false)
  })

  it('he is asked for again after a failure, and stands in once he is here', async () => {
    const f = vi.fn(async () => answer('src/assets/models/blaze-master.bin'))
    vi.stubGlobal('fetch', f)
    setDeviceTier('strong')
    await bossModelsReady(['blazeMaster'])
    expect(f).toHaveBeenCalledWith(SCULPTS.blazeMaster)
    expect(isHdBoss('blazeMaster')).toBe(true)
  })
})

describe('the Crimson, the Steel Hound and Flux', () => {
  afterEach(() => { for (const id of ['crimson', 'steelHound'] as const) useFigureRig(id, null) })

  it('are fetched where they are shown, and nowhere else', () => {
    // Flux, his cannon and the Shade in every mission; his hologram where a lesson may be held
    const flux = ['flux', 'fluxArm', 'shade']
    expect(figuresIn('scrapyard', true, true)).toEqual([...flux, 'fluxHolo', 'crimson', 'steelHound'])
    expect(figuresIn('scrapyard', true, false)).toEqual([...flux, 'fluxHolo']) // no window on a weak device
    expect(figuresIn('blaze', false, true)).toEqual([...flux, 'steelHound'])
    expect(figuresIn('cryo', false, true)).toEqual([...flux, 'icebreakerBrute'])
    expect(figuresIn('volt', false, true)).toEqual([...flux, 'arcSpider'])
    expect(figuresIn('gale', false, true)).toEqual(flux)
    expect(figuresIn('gale', false, true, true)).toEqual([...flux, 'fluxHolo'])
  })

  it('have a light version each, the Shade a light one only (else it is Flux\'s body), and nobody in review is in the game', () => {
    expect(Object.keys(FIGURE_SCULPTS).sort()).toEqual(['arcSpider', 'crimson', 'flux', 'fluxArm', 'icebreakerBrute', 'steelHound'])
    expect(Object.keys(LITE_FIGURES).sort()).toEqual(['arcSpider', 'crimson', 'flux', 'icebreakerBrute', 'shade', 'steelHound'])
    expect(FIGURE_FACES.steelHound).toBeTruthy()
    expect(FIGURE_FACES.icebreakerBrute).toBeTruthy()
    expect(FIGURE_FACES.arcSpider).toBeTruthy()
  })

  it('are drawn in code until their file is here; a weak device gets the light one, another the full one', async () => {
    const tris = (r: Rig) => r.mesh.geometry.index!.count / 3
    expect(figureRig('steelHound')).toBeNull()
    const drawn = tris(STEEL_HOUND.build())
    const f = vi.fn(async (url: string) => answer(`src/assets/models/figures/${url === LITE_FIGURES.steelHound ? 'lite/' : ''}steelHound.bin`))
    vi.stubGlobal('fetch', f)
    setDeviceTier('weak')
    await figuresReady(['steelHound'])
    const light = tris(STEEL_HOUND.build())
    expect(light).toBeLessThan(9000)
    setDeviceTier('strong')
    await figuresReady(['steelHound'])
    const full = tris(STEEL_HOUND.build())
    expect(full).toBeGreaterThan(light * 1.5)
    expect(full).toBeLessThan(drawn)
    await figuresReady(['steelHound'])
    expect(f.mock.calls.map(c => c[0])).toEqual([LITE_FIGURES.steelHound, FIGURE_SCULPTS.steelHound])
  })
})

describe('Dr. Vex as a hologram', () => {
  afterEach(() => { useHoloRig('vexMk1', null) })
  const light = async () => {
    vi.stubGlobal('fetch', vi.fn(async () => answer('src/assets/models/lite/vex-mk1.bin')))
    await projectionReady()
  }

  it('hangs over the gate\'s pad clear of the floor and of every wall, drawn or sculpted, without the damage of his second phase', async () => {
    const poi = POIS.find(p => p.kind === 'gate')!
    const [x, z] = holoSpot(poi)
    for (const sculpted of [false, true]) {
      if (sculpted) await light()
      const h = buildMasterHolo('vexMk1', '#ff2d3f', GATE_HOLO_H)
      h.root.updateMatrixWorld(true)
      h.rig.mesh.skeleton.update()
      const v = new Vector3()
      let [low, out] = [Infinity, 0]
      for (let i = 0; i < h.rig.mesh.geometry.attributes.position!.count; i++) {
        h.rig.mesh.getVertexPosition(i, v).applyMatrix4(h.rig.mesh.matrixWorld)
        low = Math.min(low, v.y)
        out = Math.max(out, Math.hypot(v.x, v.z))
      }
      expect(HOLO_LIFT - HOLO_BOB + low).toBeGreaterThan(PAD_TOP + 0.1)
      // (He turns: his widest point can face any wall)
      expect(z + out).toBeLessThan(HALL_END + GATE_DEPTH)
      expect(Math.abs(x) + out).toBeLessThan(GATE_HALF)
      expect(h.rig.bones.crack!.scale.x).toBeLessThan(0.01)
    }
  })

  it('under his ship is the light sculpt once it is here, else the pod drawn in code', async () => {
    const tris = () => {
      const h = new VexHologram(new Scene())
      const n = (h as unknown as { rig: Rig }).rig.mesh.geometry.index!.count / 3
      h.step(0.1, new Group(), 1, 0, 0, 10)
      h.dispose()
      return n
    }
    setDeviceTier('strong')
    expect(tris()).toBeGreaterThan(30000)
    await light()
    expect(tris()).toBeLessThan(10500)
    // (Built again after the first was thrown away)
    expect(tris()).toBeLessThan(10500)
  })
})

describe('the Scrapper\'s two little clones', () => {
  it('come with him where he fights, and only there', async () => {
    const f = vi.fn(async (url: string) => answer(url.includes('small') ? 'src/assets/models/small/scrapper.bin' : 'src/assets/models/scrapper.bin'))
    vi.stubGlobal('fetch', f)
    setDeviceTier('strong')
    await bossModelsReady(['scrapper'])
    expect(f.mock.calls.map(c => c[0])).toEqual([SCULPTS.scrapper])
    expect(hasSmallRig('scrapper')).toBe(false)
    await bossModelsReady(['scrapper'], 8000, true)
    expect(f).toHaveBeenLastCalledWith(SMALL_SCULPTS.scrapper)
    const count = (r: Rig): number => r.mesh.geometry.index!.count / 3 + (r.outline as Mesh).geometry.index!.count / 3
    expect(count(buildEnemyRig('scrapling'))).toBeLessThan(4500)
    useSmallRig('scrapper', null)
    useHdRig('scrapper', null)
    // Without the file: as drawn
    expect(count(buildEnemyRig('scrapling'))).toBeGreaterThan(4500)
  })
})

describe('the Lab hall', () => {
  it('shows its holograms by the light sculpts, on a strong device too (owner, 2026-12-23)', async () => {
    setDeviceTier('strong')
    const f = vi.fn(async (url: string) => answer(url.replace(/^\//, '').replace(/\?.*$/, '')))
    vi.stubGlobal('fetch', f)
    await holoModelsReady()
    const ten = Object.keys(LITE_SCULPTS) as BossId[]
    expect(ten.length).toBeGreaterThanOrEqual(10)
    // (Not one full file; one fetched before is not fetched again)
    expect(f.mock.calls.length).toBeGreaterThan(0)
    for (const [url] of f.mock.calls) expect(ten.map(id => LITE_SCULPTS[id])).toContain(url)
    for (const id of ten) {
      expect(buildMasterHolo(id, '#ffffff', 1).rig.mesh.geometry.index!.count / 3, id).toBeLessThan(10500)
      // (…and it changes nothing for the fight)
      expect(isHdBoss(id), id).toBe(false)
      useHoloRig(id, null)
    }
  })
})

describe('a weak device', () => {
  it('downloads the light version and never the full one', async () => {
    vi.resetModules()
    const f = vi.fn(async () => answer('src/assets/models/lite/blaze-master.bin'))
    vi.stubGlobal('fetch', f)
    const tier = await import('@/game/engine/sceneTier')
    tier.setDeviceTier('weak')
    const m = await import('@/game/models/bossModels')
    await m.bossModelsReady(['blazeMaster'])
    expect(f.mock.calls.map(c => (c as unknown[])[0])).toEqual([LITE_SCULPTS.blazeMaster])
  })
})
