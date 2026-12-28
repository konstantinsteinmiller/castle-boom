// @vitest-environment jsdom
// The Fortress's Gate hall (#239): a Sentinel Prototype with the health of the
// Gatekeeper that stood there, its own attacks and movement kept.
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), levelAtlas: () => new Texture(), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})
import { CELL } from '@/game/world/levelGen'
import { generateVexFortress } from '@/game/world/stages/fortress'
import { spawnClimb } from '@/game/sim/climbSpawn'
import { SECTOR_BY_ID } from '@/game/data/regions'
import { GateBoss } from '@/game/sim/gateBoss'
import { SENTINEL_PROTOTYPE } from '@/game/sim/miniBoss/sentinelPrototype'
import { createMiniBoss } from '@/game/sim/miniBosses'
import { ENEMIES, scaleDmg, scaleHp } from '@/game/data/enemies'
import { hud } from '@/game/state/hud'

const setup = async () => {
  const map = generateVexFortress(1)
  const cast = await spawnClimb(map, SECTOR_BY_ID.fortress.encounters, 30)
  const foe = cast.find(e => e.gate && e.challenge?.spec.id === 'sentinelPrototype')!
  const music: boolean[] = []
  const player = { x: 0, z: 0 }
  const run = new GateBoss({ map, player, sfx: () => {}, music: f => { music.push(f) } }, foe)
  const r = map.rooms[foe.room]!
  return { map, cast, foe, run, player, music, r }
}

describe('the Gate hall\'s Sentinel Prototype', () => {
  afterEach(() => { hud.bossName = ''; hud.bossStyle = '' })

  it('one of them, alone in the second guard hall, with the Prototype\'s own fight and the Gatekeeper\'s health', async () => {
    const { map, cast, foe } = await setup()
    // (The other gate's is Flux's own Shade: `mirrorShade.test.ts`)
    expect(cast.filter(e => e.gate).map(e => e.challenge!.spec.id)).toEqual(['mirrorShade', 'sentinelPrototype'])
    expect(cast.some(e => e.kind === 'gatekeeper')).toBe(false)
    expect(foe.room).toBe(map.terrain!.guards![1])
    expect(foe.challenge!.spec.behaviour).toBe(SENTINEL_PROTOTYPE.behaviour)
    expect(foe.def.speed).toBe(SENTINEL_PROTOTYPE.def.speed)
    expect(foe.dmg).toBe(scaleDmg(SENTINEL_PROTOTYPE.def.dmg, 30))
    expect(foe.maxHp).toBe(scaleHp(ENEMIES.gatekeeper.hp, 30))
    // Tougher than the challenge room's own.
    expect(foe.maxHp).toBeGreaterThan(createMiniBoss(foe.challenge!.spec, 30, 0, 0, map.rooms[foe.room]!).maxHp * 1.35)
  })

  it('waits offstage till Flux stands in the hall, then comes with its bar; the bar goes when it falls', async () => {
    const { foe, run, player, music, r } = await setup()
    run.update(0.1, true)
    expect(foe.offstage).toBe(true)
    expect(foe.state).toBe('idle')
    player.x = (r.x0 + 1.2) * CELL
    player.z = (r.z0 + 4.5) * CELL
    run.update(0.1, false)
    expect(foe.offstage).toBe(true)
    run.update(0.1, true)
    expect(foe.offstage).toBe(false)
    expect(foe.state).toBe('alert')
    expect(hud.bossName).toBe('miniboss.sentinelPrototype')
    for (let t = 0; t < 2; t += 0.1) run.update(0.1, true)
    expect(hud.bossHp01).toBe(1)
    foe.hp = 0
    foe.state = 'dead'
    run.update(0.1, true)
    expect(hud.bossHp01).toBe(0)
    for (let t = 0; t < 2; t += 0.1) run.update(0.1, true)
    expect(hud.bossName).toBe('')
    expect(music).toEqual([true, false])
    // Another fight's bar stays.
    hud.bossName = 'boss.other'
    for (let t = 0; t < 3; t += 0.1) run.update(0.1, true)
    expect(hud.bossName).toBe('boss.other')
  })

  it('beaten before a resume it stays down, quietly', async () => {
    const { foe, run, player, music, r } = await setup()
    foe.state = 'dead'
    player.x = (r.x0 + 4) * CELL
    player.z = (r.z0 + 4) * CELL
    for (let t = 0; t < 3; t += 0.1) run.update(0.1, true)
    expect(music).toEqual([])
    expect(hud.bossName).toBe('')
  })
})
