// @vitest-environment jsdom
// The Core Masters' health: about fourteen perfect full charges from the Flux who
// stands before them the first time, every machine on his way shot (owner, 2026-12-27).
import { describe, expect, it, vi } from 'vitest'
vi.mock('@/game/fx/markers', async () => {
  const { Mesh, Group } = await import('three')
  return { makeBlobShadow: () => new Mesh(), makeTeleRing: () => new Group(), setTeleRing: () => {} }
})
vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), levelAtlas: () => new Texture(), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})
import { BOSS_SHOTS, STAGE_XP, arrivals } from '@/game/sim/balance'
import { SECTORS } from '@/game/data/regions'
import { storyQuest } from '@/game/data/quests'
import { generateStage } from '@/game/world/stages'
import { spawnClimb } from '@/game/sim/climbSpawn'
import { miniBossFor } from '@/game/sim/miniBoss/registry'
import { ENEMIES } from '@/game/data/enemies'
import { BURST_DEF, CHAMPION_HP } from '@/game/sim/enemies'

describe('a Core Master at the first meeting', () => {
  for (const a of arrivals()) {
    if (a.sector === 'fortress') continue
    it(`${a.sector}: level ${a.doorLevel} at the door, about ${BOSS_SHOTS} perfect full charges`, () => {
      expect(Math.abs(a.shots - BOSS_SHOTS)).toBeLessThanOrEqual(0.6)
    })
  }

  it('the tutorial brings Flux to the Scrapper at level 3', () => expect(arrivals()[0]!.doorLevel).toBe(3))

  it.each(SECTORS.filter(s => s.id !== 'scrapyard' && s.id !== 'fortress').map(s => [s.id, s] as const))('%s: its cast is worth what the estimate says', async (id, s) => {
    const map = generateStage(id, storyQuest(s, 1, 0).seed)
    const cast = await spawnClimb(map, s.encounters, 1)
    let xp = miniBossFor(id)!.def.xp
    for (const e of cast) if (!e.boss) xp += e.def.xp * (e.elite ? 3 : e.champion ? CHAMPION_HP : 1)
    for (const w of map.terrain!.waves ?? []) xp += w.count * (w.total ?? 1) * (w.burst ? BURST_DEF.xp : ENEMIES[w.kind].xp)
    expect(Math.abs(xp / STAGE_XP[id] - 1), String(xp)).toBeLessThan(0.12)
  }, 60000)
})
