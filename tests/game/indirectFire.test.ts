// @vitest-environment jsdom
// Everything that comes down on a marked spot is indirect fire (`lob`), so a
// held shield takes 75 % off it (`BLOCK_CUT`, `shieldRule.test.ts`): the
// owner, 2026-12-24, found the Masters' mortars going nearly straight through.
// Played on the real AI and the real flight of the shells: whoever throws, what
// lands on Flux must say so.
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/game/audio/sfx', () => ({ sfx: () => {} }))
vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})

import { Scene } from 'three'
import { generateMap, cellCenter, type MapData } from '@/game/world/levelGen'
import { createBoss, startBossIntro, updateBoss } from '@/game/sim/bosses'
import { createEnemy, updateEnemy } from '@/game/sim/enemies'
import { createNav } from '@/game/world/nav'
import { createMiniBoss, startMiniBoss, updateMiniBoss } from '@/game/sim/miniBosses'
import { MINI_BOSSES } from '@/game/sim/miniBoss/registry'
import { CombatSystem, type CombatHost } from '@/game/sim/combat'
import { Drops, type DropHost } from '@/game/sim/drops'
import { THEMES } from '@/game/world/themes'
import type { BossId } from '@/game/models/bosses'
import type { EnemyKind } from '@/game/models/enemies'
import type { Enemy, World } from '@/game/sim/world'
import { mulberry32 } from '@/game/world/rng'

const DT = 1 / 60
const noop = (): void => {}
interface Hit { attack: string; kind: string; lob: boolean; blockable: boolean }

const world = (map: MapData, e: Enemy, dx: number, dz: number) => {
  const hits: Hit[] = []
  let shells = 0
  const w = {
    scene: new Scene(), map, nav: createNav(map), time: 0,
    player: { x: e.x + dx, z: e.z + dz, yaw: 0, pitch: 0, y: 0 },
    combat: { iframes: 0, charging: false, charge: 0, hp: 100, maxHp: 100 } as unknown as World['combat'],
    enemies: [e],
    fx: { sparks: noop, emit: noop, orbBurst: noop, flash: noop, riseRing: noop },
    markers: { spawn: noop, lane: noop, aim: noop, keep: noop, release: noop }, shocks: { spawn: noop, spawnLinear: noop },
    stats: { critChance: 0, critMul: 1.5, piercing: false, boltMul: 1, magnetMul: 1, parryBonus: 0, busterDmg: 10, chargeTimeMul: 1 },
    hitStop: 0, onEnemyKilled: noop, onPickup: noop, onPlayerHurt: noop, onPlayerDown: noop, lessonShield: () => false,
    shake: noop, sfx: noop, pull: noop, slowPlayer: noop, addEnemy: noop, skyFlash: noop, spawnWave: noop, spawnRing: noop, fireOrb: noop,
    fireEnemyShot: noop, fireMissile: noop,
    hitPlayer: (_s: Enemy | null, _d: number, o: { blockable: boolean; kind: string; lob?: boolean }) => {
      hits.push({ attack: e.attack, kind: o.kind, lob: !!o.lob, blockable: o.blockable })
      return 'hit'
    }
  } as unknown as World & CombatHost
  const c = new CombatSystem(w)
  w.lobShell = (src, tx, tz, dur, dmg) => { shells++; c.lobShell(src, tx, tz, dur, dmg) }
  return { w, c, hits, shells: () => shells }
}
const field = (): MapData => {
  const W = 40
  return { w: W, h: W, cell: new Uint8Array(W * W).fill(1), pillars: [], room: new Int16Array(W * W), rooms: [], navBlock: new Uint8Array(W * W) } as unknown as MapData
}

afterEach(() => { vi.restoreAllMocks() })

describe('a lobbed shell says it is one, whoever lobs it', () => {
  /** Everything of `run` that landed while only shells were hooked up as shots. */
  const lobbed = (e: Enemy, tick: (w: World) => void, secs: number, dist: number) => {
    const a = world(field(), e, 0, dist)
    for (let i = 0; i < secs / DT; i++) {
      a.w.time += DT
      tick(a.w)
      const before = a.hits.length
      a.c.update(DT)
      // (What lands inside the shots' own update is a shell)
      for (const h of a.hits.slice(before)) expect(h, h.attack).toMatchObject({ lob: true, blockable: false, kind: 'aoe' })
    }
    return a
  }

  it.each(['turret', 'golem', 'brute'] as EnemyKind[])('a %s', (kind) => {
    vi.spyOn(Math, 'random').mockImplementation(mulberry32(5))
    const e = createEnemy(kind, 3, 60, 60, 0, { theme: THEMES.scrapyard })
    Object.assign(e, { awake: true, state: 'engage', cd: 0 })
    const a = lobbed(e, w => {
      // (Awake, not a crate; its boulder comes after two throws)
      if (e.golem) Object.assign(e, { dormant: false, golem: Object.assign(e.golem, { unfold: 1, throws: 2 }) })
      updateEnemy(w, e, DT)
    }, 25, 8)
    expect(a.shells()).toBeGreaterThan(0)
    expect(a.hits.some(h => h.lob)).toBe(true)
  })

  it.each(['frostMaster', 'drillMaster', 'rotorMaster', 'vexMk1'] as BossId[])('%s', (id) => {
    vi.spyOn(Math, 'random').mockImplementation(mulberry32(5))
    const e = createBoss(id, 3, 60, 60, 0)
    startBossIntro(e)
    // Its second phase too: more of them lob there
    let shells = 0
    let lobs = 0
    for (const hp of [1, 0.4]) {
      Object.assign(e, { state: 'engage', st: 0, hp: Math.round(e.maxHp * hp) })
      const a = lobbed(e, w => { updateBoss(w, e, DT, null) }, 45, 6)
      shells += a.shells()
      lobs += a.hits.filter(h => h.lob).length
    }
    expect(shells).toBeGreaterThan(0)
    expect(lobs).toBeGreaterThan(0)
  })
})

describe('what a mini-boss flings onto a marked spot', () => {
  it.each([
    ['blaze', 'the hound\'s embers'], ['cryo', 'the brute\'s boulder'], ['magnet', 'the golem\'s scrap'], ['fortress', 'the prototype\'s mortar']
  ] as const)('%s: %s', (sector) => {
    vi.spyOn(Math, 'random').mockImplementation(mulberry32(11))
    const map = generateMap({ seed: 4242, rooms: 9, boss: false, challenge: true })
    const ch = map.challenge!
    const spec = MINI_BOSSES[sector as keyof typeof MINI_BOSSES]!
    const e = createMiniBoss(spec, 8, cellCenter(ch.at[0]), cellCenter(ch.at[1]), map.rooms[ch.room]!)
    startMiniBoss(e)
    const a = world(map, e, 5, 0)
    for (let i = 0; i < 60 / DT; i++) {
      a.w.time += DT
      // (The hound howls its embers down from half its health on)
      if (e.state === 'engage') e.hp = Math.min(e.hp, Math.round(e.maxHp * 0.4))
      updateMiniBoss(a.w, e, DT)
      a.c.update(DT)
    }
    const lobs = a.hits.filter(h => h.lob)
    expect(lobs.length).toBeGreaterThan(0)
    for (const h of lobs) expect(h).toMatchObject({ blockable: false, kind: 'aoe' })
  })
})

describe('what a boss drops from above', () => {
  it('says so when it is an attack, not when it is the place itself (the roof\'s lightning)', () => {
    for (const lob of [true, undefined]) {
      const hitPlayer = vi.fn(() => 'hit')
      const h = { markers: { spawn: noop }, shocks: { spawn: noop }, fx: { sparks: noop }, sfx: noop, shake: noop, hitPlayer, combat: { maxHp: 200 } } as unknown as DropHost
      const d = new Drops(h)
      d.drop({ x: 0, z: 0, y: 0, warn: 0.1, fall: 0.1, height: 1, reach: 1, cost: 0.1, lob })
      for (let i = 0; i < 20; i++) d.update(0.05, { x: 0, y: 0, z: 0 }, true)
      expect(hitPlayer).toHaveBeenCalledWith(null, 20, expect.objectContaining({ lob }))
    }
  })
})
