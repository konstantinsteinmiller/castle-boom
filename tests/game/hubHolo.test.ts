// @vitest-environment jsdom
// The Masters' holograms on the hall's pedestals (owner, 2026-12-23): their
// soles float clear of the pad's light and rim, and nothing on their backs
// (the Gale Master's cape) reaches into the portal's frame or its screen as
// they turn. Every Master, drawn in code and sculpted.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { Vector3, type BufferGeometry, type SkinnedMesh } from 'three'

vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), levelAtlas: () => new Texture(), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})

import { HOLO_BOB, HOLO_H, HOLO_LIFT, PAD_TOP, holoSpot, padDisc, padParts } from '@/game/models/hubHall'
import { drawnBossRig, poseBoss, type BossId } from '@/game/models/bosses'
import { buildSculptedRig, parseSculpt } from '@/game/models/sculpted'
import { HALL_HALF, NICHE_DEPTH, POIS } from '@/game/world/hubLayout'
import { SECTOR_BY_ID } from '@/game/data/regions'
import type { Rig } from '@/game/models/kit'

const kebab = (id: string): string => id.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)
const sculpts = (id: BossId): Array<[string, Rig]> => ['', 'lite/', 'holo/', 'review/'].flatMap((d): Array<[string, Rig]> => {
  const path = `src/assets/models/${d}${kebab(id)}.bin`
  if (!existsSync(path)) return []
  const f = readFileSync(path)
  return [[path, buildSculptedRig(parseSculpt(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer))]]
})
const top = (g: BufferGeometry): number => { g.computeBoundingBox(); return g.boundingBox!.max.y }

describe('the holograms on the pedestals', () => {
  const pads = POIS.filter(p => p.kind === 'story' && p.side !== 0)

  it('are ten, and the sculpts are found', () => {
    expect(pads).toHaveLength(10)
    expect(pads.flatMap(p => sculpts(SECTOR_BY_ID[p.sector!].boss as BossId)).length).toBeGreaterThanOrEqual(readdirSync('src/assets/models').filter(f => f.endsWith('.bin') && existsSync(`src/assets/models/lite/${f}`)).length)
  })

  it.each(pads.map(p => [p.sector!, p] as const))('%s: soles over the pad, back clear of the portal', (_, p) => {
    const id = SECTOR_BY_ID[p.sector!].boss as BossId
    // Everything on the pad but the six posts outside it
    const plate = Math.max(PAD_TOP + 0.04 + top(padDisc()), top(padParts(0, 0, false).toon[1]!), PAD_TOP + 0.065 + 0.03)
    const behind = Math.abs(holoSpot(p)[0]) - HALL_HALF
    for (const [name, rig] of [['drawn', drawnBossRig(id)] as [string, Rig], ...sculpts(id)]) {
      if (id === 'scrapper') poseBoss(rig, id, 0.3, 'idle', 0)
      rig.root.updateMatrixWorld(true)
      const k = HOLO_H / Math.max(0.5, rig.height)
      const m = rig.mesh as SkinnedMesh
      const v = new Vector3()
      let low = Infinity
      let sill = 0
      let frame = 0
      for (let i = 0; i < m.geometry.attributes.position!.count; i++) {
        m.getVertexPosition(i, v)
        v.applyMatrix4(m.matrixWorld).multiplyScalar(k)
        low = Math.min(low, v.y)
        for (const a of [-0.6, -0.3, 0, 0.3, 0.6]) {
          const back = behind - (v.z * Math.cos(a) - v.x * Math.sin(a))
          const across = Math.abs(v.x * Math.cos(a) + v.z * Math.sin(a))
          const y = v.y + HOLO_LIFT
          // The sill under the oval, 2 m wide and half a metre deep…
          if (y < 0.55 + 0.03 + HOLO_BOB && across < 1.05) sill = Math.max(sill, back)
          // …and the oval itself, 13 cm thick (its screen lies behind it)
          else frame = Math.max(frame, back)
        }
      }
      expect(low + HOLO_LIFT - HOLO_BOB, `${name}: soles`).toBeGreaterThan(plate + 0.02)
      expect(sill, `${name}: the sill`).toBeLessThan(NICHE_DEPTH - 0.06 - 0.25 - 0.03)
      expect(frame, `${name}: the frame`).toBeLessThan(NICHE_DEPTH - 0.06 - 0.13 - 0.03)
    }
  })
})
