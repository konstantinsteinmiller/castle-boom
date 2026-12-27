// The level strip under the compass needs a way from the start to the boss's
// door that the feet could take. Blackout Boulevard and the Fortress had none
// for it (their bridges of light were no floor to it), so they showed no
// strip at all (playtest 3.0.2).
import { describe, expect, it } from 'vitest'
import { STAGE_LENGTH, generateStage, type StageSector } from '@/game/world/stages'
import { cellCenter } from '@/game/world/levelGen'
import { createNav } from '@/game/world/nav'
import { buildTrailPath, createTrailPath } from '@/game/fx/objectiveTrail'

describe('the level strip', () => {
  it.each(Object.keys(STAGE_LENGTH) as StageSector[])('%s: there is a way from the start to the boss', (s) => {
    for (const seed of [0, 1, 7]) {
      const map = generateStage(s, seed)
      const nav = createNav(map)
      // (As the mission does: closed doors, the boss's own the last of them)
      for (const d of map.doors) nav.pathBlock[d.j * map.w + d.i] = d.boss ? 2 : 1
      const b = map.doors.find(d => d.boss)!
      const out = createTrailPath()
      expect(buildTrailPath(nav, map.start.x, map.start.z, cellCenter(b.i), cellCenter(b.j), out), `seed ${seed}`).toBe(true)
      expect(out.len, `seed ${seed}`).toBeGreaterThan(100)
    }
  })
})
