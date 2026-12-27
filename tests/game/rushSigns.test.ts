// What a wind-up says must be what comes (playtest 3.0.2, GDD "The language
// of a fight"): every rush lays its lane first and then runs in it, the ring
// over a rush a block takes turns white as the body arrives, the ring over a
// shooter never does, and a move that hits nobody shows no ring.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const ring = vi.hoisted(() => ({ calls: [] as Array<{ k: number; window: number }> }))
vi.mock('@/game/fx/markers', async () => {
  const { Mesh, Group } = await import('three')
  return {
    TELE_ORANGE: '#ffa21f', TELE_RED: '#ff3048', makeBlobShadow: () => new Mesh(), makeTeleRing: () => new Group(),
    setTeleRing: (g: { visible: boolean }, k: number, _red: boolean, window = 0.3) => { g.visible = true; ring.calls.push({ k, window }) }
  }
})

import { createEnemy, updateEnemy, PARRY_WINDOW, PUFFER_RING } from '@/game/sim/enemies'
import { createBoss, startBossAttack, updateBoss } from '@/game/sim/bosses'
import { HARMLESS, SHOTS } from '@/game/sim/rush'
import { BOSSES } from '@/game/data/bosses'
import { ENEMIES } from '@/game/data/enemies'
import { createNav } from '@/game/world/nav'
import { CELL, type MapData, type Room } from '@/game/world/levelGen'
import type { BossId } from '@/game/models/bosses'
import type { EnemyKind } from '@/game/models/enemies'
import type { Enemy, World } from '@/game/sim/world'

const DT = 1 / 60
const W = 40
const ROOM = { id: 0, x0: 2, z0: 2, w: 36, h: 36, depth: 0, parent: -1, children: [], role: 'fight', door: -1, cells: [] } as unknown as Room
const MID = (2 + 18) * CELL
const stubs = (): unknown => new Proxy({}, { get: () => () => {} })

interface Lane { x: number; z: number; yaw: number; long: number; half: number; halfEnd: number; r: number; kind: string }
const world = (enemies: Enemy[]) => {
  const map = { w: W, h: W, cell: new Uint8Array(W * W).fill(1), pillars: [], room: new Int16Array(W * W), rooms: [ROOM] } as unknown as MapData
  const noop = (): void => {}
  const seen = { lane: null as Lane | null, n: 0, kept: 0, hits: [] as number[] }
  const markers = new Proxy({
    aim: (_o: object, x: number, z: number, yaw: number, _k: number, s: Partial<Lane>) => {
      seen.n++
      if (s.r && seen.lane?.long) return // (a disc that travels with him, over his lane)
      seen.lane = { x, z, yaw, long: s.long ?? 0, half: s.half ?? 0, halfEnd: s.halfEnd ?? s.half ?? 0, r: s.r ?? 0, kind: s.kind ?? 'danger' }
    },
    keep: () => { seen.kept++ }
  } as Record<string, unknown>, { get: (t, k: string) => t[k] ?? noop })
  const w = {
    map, nav: createNav(map), time: 0,
    player: { x: MID, z: MID, y: 0, yaw: 0, pitch: 0 },
    combat: { iframes: 0 } as World['combat'],
    enemies, fx: stubs(), markers, shocks: stubs(),
    fireEnemyShot: noop, lobShell: noop, spawnWave: noop, spawnRing: noop, fireOrb: noop, pull: noop, slowPlayer: noop,
    spawnEnemy: noop, hitPlayer: () => { seen.hits.push(w.time); return 'hit' }, shake: noop, sfx: noop
  } as unknown as World
  return { w, seen }
}

beforeEach(() => {
  let s = 0x5eed
  const dice = vi.spyOn(Math, 'random').mockImplementation(() => {
    s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0
    return (s >>> 0) / 4294967296
  })
  ring.calls.length = 0
  return () => dice.mockRestore()
})

/** How far the machine goes from the lane's start, along it and to its side, while it acts. */
const follow = (w: World, e: Enemy, lane: Lane, tick: () => void, secs = 4) => {
  let along = 0
  let side = 0
  for (let k = 0; k < secs / DT && e.state === 'act'; k++) {
    w.time += DT
    tick()
    const dx = e.x - lane.x
    const dz = e.z - lane.z
    along = Math.max(along, dx * Math.sin(lane.yaw) + dz * Math.cos(lane.yaw))
    side = Math.max(side, Math.abs(dx * Math.cos(lane.yaw) - dz * Math.sin(lane.yaw)))
  }
  return { along, side }
}

/** Until the wind-up of `attack` is over. */
const windUp = (w: World, e: Enemy, attack: string, tick: () => void): boolean => {
  for (let k = 0; k < 30 / DT; k++) {
    w.time += DT
    if (e.state === 'engage') e.cd = Math.min(e.cd, 0)
    const was = e.state
    tick()
    if (was !== 'tele' && e.state === 'tele') ring.calls.length = 0
    if (was === 'tele' && e.state === 'act' && e.attack === attack) return true
  }
  return false
}

describe('a rush lays its lane, and runs in it', () => {
  const RUSHES: Array<[EnemyKind, string, number, 'block' | 'danger']> = [
    ['heli', 'swoop', 6, 'block'], ['hornet', 'dive', 7, 'block'], ['stalker', 'lunge', 5, 'block'], ['mite', 'bite', 2.2, 'block'],
    ['roller', 'charge', 9, 'danger'], ['roller', 'lunge', 4, 'danger'], ['brute', 'rush', 7, 'danger'], ['mole', 'lunge', 4, 'danger']
  ]
  it.each(RUSHES)('%s: %s', (kind, attack, d, says) => {
    const e = createEnemy(kind, 3, MID, MID - d, 0)
    if (kind === 'brute') e.elite = true
    e.state = 'engage'
    e.awake = true
    const { w, seen } = world([e])
    const tick = (): void => updateEnemy(w, e, DT)
    expect(windUp(w, e, attack, tick), 'it never attacked so').toBe(true)
    const lane = seen.lane!
    expect(lane, 'no lane').not.toBeNull()
    expect(lane.kind).toBe(says)
    expect(seen.n).toBeGreaterThan(15)
    // (He steps aside of a red one: it runs its whole way)
    if (says === 'danger') w.player.x += 30
    const at = follow(w, e, { ...lane }, tick)
    // It stays between the lines, and the lane is no longer than the run can hurt
    expect(at.side, 'beside its lane').toBeLessThan(0.45)
    expect(at.along, 'past its lane').toBeLessThan(lane.long + 0.35)
    expect(lane.long - at.along, 'a lane far longer than the run').toBeLessThan(2.2)
  })

  const BOSS: Array<[BossId, string, number]> = Object.entries(BOSSES).flatMap(([id, def]) =>
    [...new Set([...def.patterns, ...def.patterns2])].filter(p => ['charge', 'dashSlash', 'magnetPunch', 'spinLunge', 'boreFlight'].includes(p)).map(p => [id as BossId, p, p === 'charge' || p === 'boreFlight' ? 9 : 6] as [BossId, string, number]))
  it.each(BOSS)('%s: %s', (id, attack, d) => {
    const e = createBoss(id, 3, MID, MID - d, 0)
    e.state = 'engage'
    e.awake = true
    const { w, seen } = world([e])
    startBossAttack(w, e, attack as never)
    const tick = (): void => updateBoss(w, e, DT, ROOM)
    expect(windUp(w, e, attack, tick)).toBe(true)
    const lane = seen.lane!
    expect(lane, 'no lane').not.toBeNull()
    expect(lane.long).toBeGreaterThan(2)
    const at = follow(w, e, { ...lane }, tick, 1.6)
    expect(at.side, 'beside its lane').toBeLessThan(0.6)
    expect(at.along, 'past its lane').toBeLessThan(lane.long + 0.5)
  })

  it('the Puffer Mine marks the floor its wave will run over', () => {
    const e = createEnemy('puffer', 3, MID, MID - 2, 0)
    e.state = 'engage'
    e.awake = true
    const { w, seen } = world([e])
    for (let k = 0; k < 8 / DT && !seen.lane; k++) { w.time += DT; updateEnemy(w, e, DT) }
    expect(seen.lane?.r).toBe(PUFFER_RING)
  })
})

describe('the ring over it', () => {
  it.each([['heli', 'swoop', 6], ['hornet', 'dive', 7], ['stalker', 'lunge', 5]] as Array<[EnemyKind, string, number]>)(
    '%s %s: white as the body arrives, not as it sets off', (kind, attack, d) => {
      const e = createEnemy(kind, 3, MID, MID - d, 0)
      e.state = 'engage'
      e.awake = true
      const { w, seen } = world([e])
      expect(windUp(w, e, attack, () => updateEnemy(w, e, DT))).toBe(true)
      const go = w.time
      const white = (): boolean => { const c = ring.calls.at(-1)!; return c.k >= 1 - c.window }
      // (White already as it set off: since when)
      let at = white() ? go - ring.calls.filter(c => c.k >= 1 - c.window).length * DT : 0
      for (let k = 0; k < 2 / DT && !seen.hits.length; k++) {
        w.time += DT
        updateEnemy(w, e, DT)
        if (!at && white()) at = w.time
      }
      expect(seen.hits.length, 'it never hit').toBeGreaterThan(0)
      expect(at, 'never white').toBeGreaterThan(0)
      // From here a block is a perfect one
      expect(seen.hits[0]! - at).toBeLessThan(PARRY_WINDOW + 0.05)
    })

  it('a shooter\'s never turns white; a move that hits nobody has none', () => {
    let shots = 0
    let calm = 0
    for (const kind of Object.keys(ENEMIES) as EnemyKind[]) {
      if (kind === 'miniboss') continue
      for (const d of [2, 5, 9]) {
        const e = createEnemy(kind, 3, MID, MID - d, 0)
        e.state = 'engage'
        e.awake = true
        const { w } = world([e])
        for (let k = 0; k < 5 / DT; k++) {
          w.time += DT
          if (e.state === 'engage') e.cd = Math.min(e.cd, 0)
          ring.calls.length = 0
          updateEnemy(w, e, DT)
          if (e.state !== 'tele') continue
          if (SHOTS.has(e.attack) && !e.teleRed) for (const c of ring.calls) { shots++; expect(c.window, `${kind} ${e.attack}`).toBe(0) }
          else if (HARMLESS.has(e.attack) && !e.teleRed) { calm++; expect(e.ring.visible, `${kind} ${e.attack}`).toBe(false) }
        }
      }
    }
    for (const id of Object.keys(BOSSES) as BossId[]) {
      const def = BOSSES[id]
      for (const p of new Set([...def.patterns, ...def.patterns2])) {
        if (!SHOTS.has(p) && !HARMLESS.has(p)) continue
        const e = createBoss(id, 3, MID, MID - 7, 0)
        e.state = 'engage'
        e.awake = true
        const { w } = world([e])
        startBossAttack(w, e, p)
        for (let k = 0; k < 3 / DT && e.state === 'tele'; k++) {
          w.time += DT
          ring.calls.length = 0
          updateBoss(w, e, DT, ROOM)
          if ((e.state as string) !== 'tele' || e.attack !== p || e.teleRed) continue
          if (SHOTS.has(p)) for (const c of ring.calls) { shots++; expect(c.window, `${id} ${p}`).toBe(0) }
          else { calm++; expect(e.ring.visible, `${id} ${p}`).toBe(false) }
        }
      }
    }
    expect(shots).toBeGreaterThan(500)
    expect(calm).toBeGreaterThan(20)
  })
})
