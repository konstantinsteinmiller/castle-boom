// @vitest-environment jsdom
// The Ice Golem of Glacier Run (#246): the Icebreaker Brute's moves on an
// ordinary machine, an ice breath of its own, fire as its bane, the boss door it
// holds shut and Atlas's word on it; and what waits over the slide puzzle.
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/use/useAds', () => ({ showMidgameAd: async () => {} }))
vi.mock('@/use/useAdGate', () => ({ canShowInterstitial: () => false, markInterstitialShown: () => {} }))
vi.mock('@/use/useCrazyGames', () => ({ triggerHappytime: () => {} }))
vi.mock('@/game/engine/app', () => ({ app: { setMode: () => {}, setWanted: () => {} } }))
vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})

import { Group, Scene, type BufferGeometry } from 'three'
import { CombatSystem, type CombatHost } from '@/game/sim/combat'
import { createEnemy, syncEnemyVisual, updateEnemy } from '@/game/sim/enemies'
import { FIRE_ON_ICE, iceGuarded } from '@/game/sim/iceGolem'
import { beginBrute, FROST_HALF, FROST_RANGE, FROST_SLOW, FROST_TELE } from '@/game/sim/miniBoss/icebreakerBrute'
import { Mission } from '@/game/sim/mission'
import { SlideIceFeature } from '@/game/sim/stages/slideIce'
import { ClimbRun } from '@/game/sim/climb'
import { iceGolemParts } from '@/game/models/iceGolem'
import { createNav, floorAt } from '@/game/world/nav'
import { CELL, cellCenter, type MapData, type Room } from '@/game/world/levelGen'
import { generateGlacier } from '@/game/world/stages/cryo'
import { generateStage } from '@/game/world/stages'
import { THEMES } from '@/game/world/themes'
import { SECTOR_BY_ID } from '@/game/data/regions'
import type { AtlasLine } from '@/game/sim/atlas'
import type { Enemy, World } from '@/game/sim/world'
import { levelBlueprint } from './slideHelp'
import { coplanarPairs } from './coplanar'

const DT = 1 / 60
const N = 16
const ROOM = { id: 0, x0: 1, z0: 1, w: 14, h: 14, depth: 0, parent: -1, children: [], role: 'combat', door: -1, cells: [] } as unknown as Room
const MID = 8 * CELL

interface Hit { dmg: number; kind: string; blockable: boolean }
const arena = (e: Enemy, at: { x: number; z: number; y?: number }) => {
  const map = { w: N, h: N, cell: new Uint8Array(N * N).fill(1), pillars: [], room: new Int16Array(N * N), rooms: [ROOM] } as unknown as MapData
  const hits: Hit[] = []
  const slows: number[] = []
  const stub = (): void => {}
  const any = (): unknown => new Proxy({}, { get: () => stub })
  const w = {
    scene: new Scene(), map, nav: createNav(map), time: 0, player: { x: at.x, z: at.z, y: at.y ?? 0, yaw: 0, pitch: 0 }, enemies: [e],
    combat: { iframes: 0 }, fx: any(), markers: any(), shocks: any(),
    stats: { critChance: 0, critMul: 1.5, piercing: false }, hitStop: 0, sfx: stub, shake: stub, onDeflect: stub, onEnemyKilled: stub,
    fireEnemyShot: stub, lobShell: stub, spawnWave: stub, spawnRing: stub, fireOrb: stub, pull: stub, spawnEnemy: stub,
    slowPlayer: (k: number) => { slows.push(k) },
    hitPlayer: (_e: Enemy, dmg: number, o: Hit) => { hits.push({ dmg, kind: o.kind, blockable: o.blockable }); return 'hit' }
  } as unknown as World & CombatHost
  const sys = new CombatSystem(w)
  return { w, sys, hits, slows }
}
const wild = (opts = {}) => {
  const e = createEnemy('iceGolem', 5, MID, MID, 0, opts)
  new Group().add(e.root)
  e.awake = true
  e.state = 'engage'
  e.floor = 0
  e.leash = [CELL, CELL, 15 * CELL, 15 * CELL]
  e.cd = 0
  return e
}
/** Its breath from the first frame of the wind-up on, Flux `off` rad beside its aim once it is locked. */
const breathe = (off: number, dist: number, y = 0) => {
  const e = wild()
  const r = arena(e, { x: MID, z: MID + dist, y })
  e.yaw = 0
  beginBrute(r.w, e, e.iceFoe!.mem, 'breath', ROOM)
  const p = r.w.player
  let first = -1
  for (let n = 0; n < 60 * 4 && (e.state === 'tele' || e.state === 'act'); n++) {
    if (e.state === 'act') { p.x = e.x + Math.sin(e.yaw + off) * dist; p.z = e.z + Math.cos(e.yaw + off) * dist }
    r.w.time += DT
    updateEnemy(r.w, e, DT)
    syncEnemyVisual(e, r.w.time, DT)
    if (first < 0 && r.hits.length) first = r.w.time
  }
  return { ...r, e, first }
}

let seed = 1
beforeEach(() => {
  seed = 0x5eed
  const dice = vi.spyOn(Math, 'random').mockImplementation(() => {
    seed = (Math.imul(seed ^ (seed >>> 15), 2246822507) + 0x9e3779b9) >>> 0
    return seed / 4294967296
  })
  return () => dice.mockRestore()
})

describe('its ice breath', () => {
  it('hits and chills whoever stands in the cone, never before the wind-up is over', () => {
    const b = breathe(0, 4)
    expect(b.first).toBeGreaterThanOrEqual(FROST_TELE - 0.02)
    expect(b.hits.length).toBeGreaterThanOrEqual(2)
    expect(b.slows.every(k => k === FROST_SLOW)).toBe(true)
    // (A whole breath stood through is a heavy blow, not two)
    expect(b.hits.reduce((s, h) => s + h.dmg, 0)).toBeLessThan(b.e.dmg * 1.7)
  })

  it('leaves whoever is beside the cone, past its end or on another floor alone', () => {
    expect(breathe(FROST_HALF + 0.45, 4).hits).toHaveLength(0)
    expect(breathe(0, FROST_RANGE + 1.4).hits).toHaveLength(0)
    expect(breathe(0, 4, 3).hits).toHaveLength(0)
  })
})

describe('its fight', () => {
  it('has all four moves of its own, and starts none at a Flux on another floor', () => {
    const e = wild()
    const { w } = arena(e, { x: MID, z: MID + 5 })
    const seen = new Set<string>()
    for (let n = 0; n < 60 * 60; n++) {
      w.time += DT
      e.hp = e.maxHp
      updateEnemy(w, e, DT)
      if (e.state === 'tele' || e.state === 'act') seen.add(e.attack)
    }
    expect([...seen].sort()).toEqual(['boulder', 'breath', 'shield', 'slam'])
    const up = wild()
    const other = arena(up, { x: MID, z: MID + 5, y: 3 })
    for (let n = 0; n < 60 * 8; n++) { other.w.time += DT; updateEnemy(other.w, up, DT); expect(up.state).not.toBe('tele') }
  })

  it('leaves nothing of a move behind when it reels or falls', () => {
    const e = wild()
    const { w } = arena(e, { x: MID, z: MID + 4 })
    beginBrute(w, e, e.iceFoe!.mem, 'breath', ROOM)
    for (let n = 0; n < 30; n++) { w.time += DT; updateEnemy(w, e, DT); syncEnemyVisual(e, w.time, DT) }
    const mark = e.iceFoe!.mem.wild!.mark!
    expect(mark.mesh.visible).toBe(true)
    e.state = 'dead'
    e.deathT = 0
    updateEnemy(w, e, DT)
    syncEnemyVisual(e, w.time, DT)
    expect(mark.mesh.visible).toBe(false)
    expect(e.ring.visible).toBe(false)
  })
})

describe('fire', () => {
  const blow = (weapon?: 'flameWave' | 'thunderArc') => {
    const e = wild()
    const { sys } = arena(e, { x: MID, z: MID + 5 })
    e.hp = e.maxHp = 10000
    sys.damageEnemy(e, 100, { crit: false, charge: 0, fromX: MID, fromZ: MID + 5, x: MID, y: 1.6, z: MID + 1, color: '#fff', special: !!weapon, weapon })
    return 10000 - e.hp
  }
  it('is its bane: the Flame Wave does three times what it does to others', () => {
    expect(blow('flameWave') / blow('thunderArc')).toBeCloseTo(FIRE_ON_ICE, 1)
  })

  it('breaks its shield, which keeps quick shots off from the front only', () => {
    const e = wild()
    const { w, sys } = arena(e, { x: MID, z: MID + 6 })
    e.iceFoe!.mem.sinceShield = 99
    for (let n = 0; n < 60 * 20 && !iceGuarded(e, MID, MID + 6); n++) { w.time += DT; e.iceFoe!.mem.sinceShield = 99; e.hp = e.maxHp * 0.5; updateEnemy(w, e, DT) }
    expect(iceGuarded(e, e.x + Math.sin(e.yaw) * 5, e.z + Math.cos(e.yaw) * 5)).toBe(true)
    expect(iceGuarded(e, e.x - Math.sin(e.yaw) * 5, e.z - Math.cos(e.yaw) * 5)).toBe(false)
    const shot = { crit: false, charge: 0, fromX: e.x + Math.sin(e.yaw) * 5, fromZ: e.z + Math.cos(e.yaw) * 5, x: e.x, y: 1.6, z: e.z, color: '#fff' }
    e.hp = e.maxHp = 10000
    sys.damageEnemy(e, 100, shot)
    const quick = 10000 - e.hp
    expect(quick).toBeLessThan(50)
    sys.damageEnemy(e, 100, { ...shot, special: true, weapon: 'flameWave' })
    expect(e.state).toBe('stun')
    updateEnemy(w, e, DT)
    expect(iceGuarded(e, shot.fromX, shot.fromZ)).toBe(false)
  })
})

describe('where it stands', () => {
  const m = generateGlacier(3)
  const t = m.terrain!
  it('three of them: a plain one after the cameo, a champion past the icicles, an elite before the boss door', () => {
    const ice = t.foes.filter(f => f.kind === 'iceGolem')
    expect(ice.map(f => [t.sections[f.room], !!f.champion, !!f.elite])).toEqual([['spikes', false, false], ['icicles', true, false], ['descent', false, true]])
    const boss = m.doors.find(d => d.boss)!
    expect(t.bossGuard).toEqual({ room: boss.from, kind: 'iceGolem' })
  })

  it('a champion Bulwark and a champion Guardroid stand before the Gale Master\'s door', () => {
    for (const seed of [0, 7]) {
      const g = generateStage('gale', seed)
      const boss = g.doors.find(d => d.boss)!
      expect(g.terrain!.foes.filter(f => f.room === boss.from && f.champion).map(f => f.kind).sort()).toEqual(['brute', 'bulwark'])
    }
  })

  it('holds the boss door until it is down, whoever else is left there', () => {
    const boss = m.doors.find(d => d.boss)!
    const held = new Set<number>()
    const foe = (kind: string) => ({ kind, room: boss.from, state: 'idle', offstage: false, x: 0, z: 0 })
    const golem = foe('iceGolem')
    const mission = Object.assign(Object.create(Mission.prototype) as object, {
      map: m, enemies: [golem, foe('hardhat')], guardDoors: [], guardWaived: new Set(), time: 0, player: { x: 0, z: 0 }, doors: [],
      holdDoor: (id: number) => held.add(id), releaseDoor: (id: number) => held.delete(id)
    }) as unknown as { setupGuards(): void; stepGuards(): void }
    mission.setupGuards()
    expect(held.has(boss.id)).toBe(true)
    mission.stepGuards()
    expect(held.has(boss.id)).toBe(true)
    golem.state = 'dead'
    mission.stepGuards()
    expect(held.has(boss.id)).toBe(false)
  })

  it('Atlas names fire each time Flux walks in on one, not while he stays or once it is down', () => {
    const f = t.foes.find(q => q.kind === 'iceGolem')!
    const golem = { kind: 'iceGolem', room: f.room, state: 'idle', offstage: false }
    const said: AtlasLine[] = []
    const inside = { x: f.x, z: f.z }
    const player = { x: m.start.x, z: m.start.z }
    const mission = Object.assign(Object.create(Mission.prototype) as object, { map: m, enemies: [golem], player, iceRoom: -1, say: (l: AtlasLine) => { said.push(l) } }) as unknown as { stepIceWarning(): void }
    const go = (at: { x: number; z: number }) => { Object.assign(player, at); for (let n = 0; n < 5; n++) mission.stepIceWarning() }
    go(inside)
    expect(said).toEqual(['warn.iceGolem'])
    go(m.start)
    go(inside)
    expect(said).toHaveLength(2)
    golem.state = 'dead'
    go(m.start)
    go(inside)
    expect(said).toHaveLength(2)
  })
})

describe('over the slide puzzle', () => {
  const { hostFor, body } = levelBlueprint(THEMES.cryo, SECTOR_BY_ID.cryo.encounters, () => new Scene(), () => new Group())
  it('four drones, one of each, come with the first step on the ice, once', () => {
    const map = generateGlacier(5)
    const host = hostFor(map)
    const came: Enemy[] = []
    host.addEnemy = (e) => { came.push(e) }
    const f = new ClimbRun(host, 1).features.find((x): x is SlideIceFeature => x instanceof SlideIceFeature)!
    const [i, j] = map.terrain!.slideFoot!
    const x = cellCenter(i)
    const z = cellCenter(j)
    const p = body(x, z, floorAt(createNav(map), x, z))
    const out: [number, number] = [0, 0]
    expect(came).toHaveLength(0)
    f.carry(p, out, DT)
    expect(came.map(e => [e.kind, !!e.armored, !!e.repair, !!e.burst])).toEqual([['heli', true, false, false], ['heli', false, false, false], ['heli', false, false, true], ['heli', false, true, false]])
    for (const e of came) {
      expect(map.terrain!.slide![Math.floor(e.z / CELL) * map.w + Math.floor(e.x / CELL)] || map.navBlock[Math.floor(e.z / CELL) * map.w + Math.floor(e.x / CELL)]).toBeTruthy()
      expect(Math.hypot(e.x - x, e.z - z)).toBeGreaterThan(5)
    }
    f.carry(p, out, DT)
    expect(came).toHaveLength(4)
    // A run resumed from its save does not get them again.
    const again = new ClimbRun(host, 1).features.find((q): q is SlideIceFeature => q instanceof SlideIceFeature)!
    again.restore(f.save())
    again.carry(p, out, DT)
    expect(came).toHaveLength(4)
  })
})

describe('drawn in code', () => {
  it('has no two surfaces in one plane', () => {
    // (Bone by bone: they move against each other)
    const parts = (iceGolemParts() as unknown as { parts: Array<{ bone: number; geo: BufferGeometry }> }).parts
    expect(parts.length).toBeGreaterThan(20)
    for (const bone of new Set(parts.map(p => p.bone))) expect(coplanarPairs(parts.filter(p => p.bone === bone).map(p => p.geo), 0.002)).toHaveLength(0)
  })
})
