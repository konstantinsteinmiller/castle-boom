// @vitest-environment jsdom
// What the machines know about the player (`sim/foresight.ts`): their pace, where
// he is going, how he gets away, and which dodges were real ones.
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/game/audio/sfx', () => ({ sfx: () => {} }))
vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})

import { Foresight, RUSH, RUSH_TOP, aimAt, aimYaw, closer, hurry, stepIn, warned } from '@/game/sim/foresight'
import { FloorMarkers } from '@/game/fx/markers'
import { createEnemy, updateEnemy } from '@/game/sim/enemies'
import { createBoss, startBossAttack, updateBoss } from '@/game/sim/bosses'
import { ENEMIES } from '@/game/data/enemies'
import { createNav } from '@/game/world/nav'
import { CELL, type MapData, type Room } from '@/game/world/levelGen'
import type { Enemy, World } from '@/game/sim/world'

const DT = 1 / 60
const N = 40
const ROOM = { id: 0, x0: 2, z0: 2, w: 36, h: 36, depth: 0, parent: -1, children: [], role: 'fight', door: -1, cells: [] } as unknown as Room
const stubs = (): unknown => new Proxy({}, { get: () => () => {} })
const saved = (score: number): number[] => [score, score, score, score]
const MID = 20 * CELL

const world = (score: number | null, opts: { lessons?: boolean; first?: boolean } = {}) => {
  const cell = new Uint8Array(N * N).fill(1)
  const map = { w: N, h: N, cell, pillars: [], room: new Int16Array(N * N), navBlock: new Uint8Array(N * N), rooms: [ROOM] } as unknown as MapData
  const noop = (): void => {}
  const player = { x: MID, z: MID, y: 0, yaw: 0, pitch: 0 }
  const markers = new FloorMarkers()
  markers.watched = player
  const shots: number[] = []
  const w = {
    map, nav: createNav(map), time: 0, player,
    combat: { hp: 100, maxHp: 100, dead: false, slideT: 0, iframes: 0 },
    enemies: [] as Enemy[], fx: stubs(), markers, shocks: stubs(),
    fireEnemyShot: (_e: Enemy, _x: number, _y: number, _z: number, dx: number, _dy: number, dz: number) => { shots.push(Math.atan2(dx, dz)) },
    lobShell: noop, spawnWave: noop, spawnRing: noop, fireOrb: noop, hitPlayer: () => 'miss', shake: noop, sfx: noop,
    foresight: score === null ? undefined : new Foresight(saved(score), opts)
  } as unknown as World & { foresight: Foresight }
  markers.onEscaped = by => w.foresight?.dodged(by as Enemy)
  const step = (vx = 0, vz = 0, n = 1): void => {
    for (let k = 0; k < n; k++) {
      w.time += DT
      player.x += vx * DT
      player.z += vz * DT
      for (const e of w.enemies) updateEnemy(w, e, DT)
      w.foresight?.step(w as never, DT, true)
      markers.update(DT, w.time)
    }
  }
  return { w, step, markers, shots, player }
}

const foe = (w: World, kind: Parameters<typeof createEnemy>[0], dx: number, dz: number): Enemy => {
  const e = createEnemy(kind, 1, w.player.x + dx, w.player.z + dz, 0)
  e.awake = true
  e.state = 'engage'
  e.cd = 99
  w.enemies.push(e)
  return e
}

afterEach(() => { vi.restoreAllMocks() })

describe('pace', () => {
  it.each([[5, 2.6, 0.9], [95, 0.8, 1.2]])('score %i: pause ×%f, walking speed ×%f, and its kind stays as it was', (score, pause, speed) => {
    const { w, step } = world(score)
    const e = foe(w, 'brute', 0, -9)
    const built = { ...ENEMIES.brute }
    step()
    expect(e.def.cooldown).toBeCloseTo(built.cooldown * pause)
    expect(e.def.speed).toBeCloseTo(built.speed * speed)
    expect(ENEMIES.brute.cooldown).toBe(built.cooldown)
    expect(ENEMIES.brute.speed).toBe(built.speed)
    // Again and again, it is never paced twice
    step(0, 0, 30)
    expect(e.def.speed).toBeCloseTo(built.speed * speed)
  })

  it('a weak player’s bosses pause a little longer, ordinary machines much longer', () => {
    const { w, step } = world(10)
    const b = createBoss('scrapper', 3, w.player.x, w.player.z - 9, 0)
    const e = foe(w, 'hardhat', 3, -9)
    const was = b.def.cooldown
    w.foresight.step({ time: 1, player: w.player, combat: w.combat, enemies: [b, e] }, DT, true)
    expect(b.def.cooldown).toBeCloseTo(was * 1.2)
    expect(e.def.cooldown).toBeCloseTo(ENEMIES.hardhat.cooldown * 2.6)
    step()
  })

  it('a Twin Master pauses like a boss from the first moment', () => {
    const { w } = world(10)
    const e = foe(w, 'echo', 0, -9)
    expect(e.twin).toBeUndefined()
    w.foresight.step({ time: 1, player: w.player, combat: w.combat, enemies: [e] }, DT, true)
    expect(e.def.cooldown).toBeCloseTo(ENEMIES.echo.cooldown * 1.2)
  })

  it('one who is attacked and cannot turn to them loses his aim points; one who faces them, or is left alone, does not', () => {
    const after = (yaw: number, state: Enemy['state'], s = 25): number => {
      const { w } = world(50)
      const e = foe(w, 'trooper', 0, -9)
      w.player.yaw = yaw
      for (let t = 0; t < s; t += DT) {
        w.time += DT
        e.state = state
        e.attack = 'burst'
        w.foresight.step({ time: w.time, player: w.player, combat: w.combat, enemies: [e] }, DT, true)
      }
      return w.foresight.meter.save()[1]!
    }
    // Ahead of him is −z
    expect(after(0, 'act')).toBe(50)
    expect(after(Math.PI, 'act')).toBeLessThan(10)
    expect(after(Math.PI / 2, 'act')).toBeLessThan(10)
    expect(after(Math.PI, 'engage')).toBe(50)
    // A moment's back turned is none of it
    expect(after(Math.PI, 'act', 3)).toBe(50)
  })

  it('covers the bosses too', () => {
    const { w, step } = world(95)
    const b = createBoss('scrapper', 3, w.player.x, w.player.z - 9, 0)
    const was = { ...b.def }
    w.foresight.step({ time: 1, player: w.player, combat: w.combat, enemies: [b] }, DT, true)
    expect(b.def.cooldown).toBeCloseTo(was.cooldown * 0.8)
    expect(b.def.speed).toBeCloseTo(was.speed * 1.2)
    step()
  })

  it('a boss keeps closer to an expert, never on his toes; a machine does not', () => {
    const keeps = (id: 'frostMaster' | 'neonMaster', score: number): { mean: number; least: number } => {
      const { w } = world(score)
      const b = createBoss(id, 3, w.player.x, w.player.z - 9, 0)
      b.awake = true
      b.offstage = false
      b.state = 'engage'
      let sum = 0
      let n = 0
      let least = 99
      for (let k = 0; k < 60 * 40; k++) {
        w.time += DT
        w.foresight.step({ time: w.time, player: w.player, combat: w.combat, enemies: [b] }, DT, true)
        for (const id of ['defence', 'health'] as const) w.foresight.meter.parts[id] = score / 100
        // Only its walk: no attack ever comes due
        b.cd = 9
        updateBoss(w, b, DT)
        if (k < 300) continue
        const d = Math.hypot(b.x - w.player.x, b.z - w.player.z)
        sum += d
        n++
        least = Math.min(least, d)
      }
      return { mean: sum / n, least }
    }
    for (const id of ['frostMaster', 'neonMaster'] as const) {
      // (Its walk is dice of its own number: ten of them)
      const runs = Array.from({ length: 10 })
      const near = runs.map(() => keeps(id, 95))
      const far = runs.map(() => keeps(id, 80))
      const mean = (l: typeof near): number => l.reduce((s, k) => s + k.mean, 0)
      expect(mean(near) / mean(far)).toBeLessThan(0.94)
      for (const k of near) expect(k.least).toBeGreaterThan(1.4)
    }
    const { w, step } = world(95)
    const e = foe(w, 'trooper', 0, -9)
    step()
    expect(closer(e)).toBe(1)
  })

  it('an expert’s boss hurries after him when it is too far off, no quicker than he can get away from', () => {
    const b = createBoss('frostMaster', 3, 0, 0, 0)
    const paced = (band: number): typeof b => Object.assign(b, { pace: { speed: 3, cooldown: 1, pause: 1, band } })
    // Up to 80 and within its band: its own speed
    expect(hurry(paced(1), 3, 20, 6)).toBe(3)
    expect(hurry(paced(0.7), 3, 6, 6)).toBe(3)
    // Eased in over the first metre and a half, half of it at 85
    expect(hurry(b, 3, 6.75, 6)).toBeCloseTo(3 * (1 + (RUSH - 1) / 2))
    expect(hurry(b, 3, 12, 6)).toBeCloseTo(3 * RUSH)
    expect(hurry(paced(0.85), 3, 12, 6)).toBeCloseTo(3 * (1 + (RUSH - 1) / 2))
    // Capped; one that is quicker anyway keeps its own
    expect(hurry(paced(0.7), 5, 12, 6)).toBe(RUSH_TOP)
    expect(hurry(b, 7, 12, 6)).toBe(7)
  })

  it('…and so is there sooner', () => {
    const takes = (score: number): number => {
      const { w } = world(score)
      const b = createBoss('frostMaster', 3, w.player.x, w.player.z - 13, 0)
      Object.assign(b, { awake: true, offstage: false, state: 'engage' })
      let t = 0
      for (; t < 20; t += DT) {
        w.time += DT
        w.foresight.step({ time: w.time, player: w.player, combat: w.combat, enemies: [b] }, DT, true)
        for (const id of ['defence', 'health'] as const) w.foresight.meter.parts[id] = score / 100
        b.cd = 9
        updateBoss(w, b, DT)
        if (Math.hypot(b.x - w.player.x, b.z - w.player.z) < 9.2) break
      }
      return t
    }
    // (80 already walks 15 % faster than built)
    expect(takes(95) / takes(80)).toBeLessThan(0.75)
  })

  it('really walks faster', () => {
    const run = (score: number): number => {
      const { w, step } = world(score)
      const e = foe(w, 'brute', 0, -14)
      const z = e.z
      step(0, 0, 60)
      return e.z - z
    }
    expect(run(95) / run(50)).toBeGreaterThan(1.12)
    expect(run(5) / run(50)).toBeLessThan(0.95)
  })

  it('the first mission follows the pace, but nobody leads, learns or closes in; on a replay its boss does', () => {
    for (const first of [true, false]) {
      const { w, step } = world(95, { lessons: true, first })
      const e = foe(w, 'brute', 0, -9)
      const b = createBoss('scrapper', 3, w.player.x, w.player.z - 9, 0)
      const built = { ...b.def }
      step(4, 0, 40)
      w.foresight.step({ time: 1, player: w.player, combat: w.combat, enemies: [b] }, DT, true)
      expect(e.def.speed).toBeCloseTo(ENEMIES.brute.speed * 1.2)
      expect(b.def.cooldown).toBeCloseTo(built.cooldown * 0.8)
      expect(b.def.speed).toBeCloseTo(built.speed * 1.2)
      // The lessons' machines aim at him, always
      expect(aimAt(w, e, 1)).toBe(w.player)
      step(4, 0, 40)
      expect(aimAt(w, b, 1) === w.player).toBe(first)
      expect(closer(b)).toBeCloseTo(first ? 1 : 0.7)
      expect(w.foresight.describe()).toContain(first ? 'pause ×0.80 · speed ×1.20 · first mission' : '· leads')
    }
  })
})

describe("a boss's warning", () => {
  const boss = { boss: true } as unknown as Enemy
  it('shrinks from 50 on, never under what a player can answer; not in the first mission', () => {
    expect(warned(world(20).w, boss, 1)).toBe(1)
    expect(warned(world(50).w, boss, 1)).toBeCloseTo(0.9)
    expect(warned(world(80).w, boss, 1)).toBeCloseTo(0.7)
    expect(warned(world(95).w, boss, 1)).toBeCloseTo(0.6)
    expect(warned(world(95).w, boss, 0.6)).toBe(0.45)
    expect(warned(world(95).w, boss, 0.35)).toBe(0.35)
    expect(warned(world(95, { lessons: true, first: true }).w, boss, 1)).toBe(1)
    expect(warned(world(95, { lessons: true }).w, boss, 1)).toBeCloseTo(0.6)
  })

  it('is the length of every wind-up of his, of the mark under it and of his blast', () => {
    const spawns: number[] = []
    const winds = (score: number, pick: string): { e: Enemy; w: World } => {
      const { w } = world(score)
      w.markers.spawn = ((_x: number, _z: number, _r: number, dur: number) => { spawns.push(dur) }) as never
      const e = createBoss('scrapper', 3, w.player.x, w.player.z - 5, 0)
      Object.assign(e, { awake: true, offstage: false, state: 'engage' })
      startBossAttack(w, e, pick)
      return { e, w }
    }
    for (const a of ['charge', 'stomp', 'scrapToss', 'whirlwind']) expect(winds(95, a).e.teleDur / winds(20, a).e.teleDur, a).toBeCloseTo(0.6, 1)
    const at = spawns.length
    const built = winds(20, 'stomp').e.teleDur
    const quick = winds(95, 'stomp').e.teleDur
    expect(spawns[at]! - spawns[at + 1]!).toBeCloseTo(built - quick)
    for (const [score, s] of [[20, 3], [95, 1.8]] as const) {
      const { e, w } = winds(score, 'chargedBlast')
      for (let k = 0; k < 240 && !e.bossShield; k++) { w.time += DT; updateBoss(w, e, DT) }
      expect(spawns[spawns.length - 1]).toBeCloseTo(s)
      expect(e.bossShield).toBeCloseTo(s, 1)
    }
  })
})

describe('a step nearer as it winds up', () => {
  const wound = (score: number, pick: string, d: number): number => {
    const { w } = world(score)
    const e = createBoss('frostMaster', 3, w.player.x, w.player.z - d, 0)
    Object.assign(e, { awake: true, offstage: false, state: 'engage' })
    w.foresight.step({ time: 1, player: w.player, combat: w.combat, enemies: [e] }, DT, true)
    startBossAttack(w, e, pick)
    while (e.state === 'tele') { w.time += DT; updateBoss(w, e, DT) }
    return d - Math.hypot(e.x - w.player.x, e.z - w.player.z)
  }
  it("an expert's boss comes in, others stand; never on his toes, and rooted for what is measured from there", () => {
    const steps = [80, 85, 95].map(s => wound(s, 'freezeFloor', 8))
    expect(steps[0]).toBeCloseTo(0)
    expect(steps[2]).toBeGreaterThan(0.6)
    expect(steps[2]).toBeGreaterThan(steps[1]!)
    expect(wound(95, 'homingSalvo', 8)).toBeCloseTo(0)
    expect(wound(95, 'freezeFloor', 2.3)).toBeLessThan(0.1)
  })

  it('all of it in the first part of the wind-up', () => {
    const e = { state: 'tele', st: 0.3, teleDur: 1, pace: { band: 0.7 } } as unknown as Enemy
    expect(stepIn(e, 3, 9, 4)).toBeCloseTo(3 * RUSH)
    expect(stepIn(e, 5, 9, 4)).toBe(RUSH_TOP)
    expect(stepIn(e, 3, 4, 4)).toBe(0)
    e.st = 0.65
    expect(stepIn(e, 3, 9, 4)).toBe(0)
    e.st = 0.3
    e.prey = {} as never
    expect(stepIn(e, 3, 9, 4)).toBe(0)
  })
})

describe("a mini-boss's warning", () => {
  const mini = { challenge: {} } as unknown as Enemy
  it('shrinks with the score, never under what a player can answer', () => {
    expect(warned(world(95).w, mini, 1.1)).toBeCloseTo(0.66)
    expect(warned(world(30).w, mini, 1.1)).toBeCloseTo(0.99)
    expect(warned(world(95).w, mini, 0.6)).toBe(0.45)
    expect(warned(world(null).w, mini, 1.1)).toBe(1.1)
  })
  it("is nobody else's", () => { expect(warned(world(95).w, {} as Enemy, 1.1)).toBe(1.1) })
})

describe('where he is going', () => {
  it('up to 60 at where he stands, above it ahead of him', () => {
    for (const score of [30, 60]) {
      const { w, step } = world(score)
      const e = foe(w, 'hopper', 0, -8)
      step(4.7, 0, 40)
      expect(aimAt(w, e, 1)).toBe(w.player)
    }
    const { w, step } = world(75)
    const e = foe(w, 'hopper', 0, -8)
    step(4.7, 0, 40)
    const at = aimAt(w, e, 0.8)
    expect(at.x - w.player.x).toBeGreaterThan(2)
    expect(at.x - w.player.x).toBeLessThan(4.3)
    expect(at.z).toBeCloseTo(w.player.z, 1)
  })

  it('a leap, its mark and a shot go there', () => {
    const { w, step, markers, player } = world(78)
    const spawn = vi.spyOn(markers, 'spawn')
    const e = foe(w, 'hopper', 0, -8)
    step(4, 0, 40)
    e.cd = 0
    for (let k = 0; k < 90 && !spawn.mock.calls.length; k++) step(4, 0)
    const [x, z] = spawn.mock.calls[0]!
    expect(x - player.x).toBeGreaterThan(1.2)
    expect([e.tx, e.tz]).toEqual([x, z])
    const bearing = Math.atan2(player.x - e.x, player.z - e.z)
    expect(aimYaw(w, e, 10) - bearing).toBeGreaterThan(0.1)
  })

  it('never into a wall', () => {
    const { w, step, player } = world(95)
    const e = foe(w, 'turret', 0, -8)
    for (let i = 0; i < N; i++) w.map.cell[i * N + 21] = 0
    ;(w as { nav: unknown }).nav = createNav(w.map)
    player.x = 21 * CELL - 2.6
    step(4, 0, 30)
    for (let k = 0; k < 20; k++) expect(aimAt(w, e, 1).x).toBeLessThan(21 * CELL)
  })

  it('a machine after the Crimson, and a world without it, aim as built', () => {
    const { w, step } = world(95)
    const e = foe(w, 'hopper', 0, -8)
    step(4, 0, 30)
    e.prey = {} as Enemy['prey']
    expect(aimAt(w, e, 1)).toBe(w.player)
    expect(aimAt(world(null).w, e, 1)).toEqual({ x: MID, z: MID, y: 0, yaw: 0, pitch: 0 })
  })
})

describe('his ways', () => {
  /** `n` attacks, out of each to the same side as the machine sees it. */
  const lesson = (score: number, side: 1 | -1, n = 7) => {
    const g = world(score)
    const e = foe(g.w, 'turret', 0, -9)
    e.state = 'engage'
    for (let k = 0; k < n; k++) {
      g.player.x = MID
      g.player.z = MID
      e.state = 'tele'
      e.attack = 'lob'
      e.st = 0
      e.teleDur = 0.6
      const frozen = { time: 0, player: g.player, combat: g.w.combat, enemies: [e] }
      for (let t = 0; t < 90; t++) {
        g.w.time += DT
        frozen.time = g.w.time
        e.st += DT
        if (e.st > 0.6 && e.state === 'tele') { e.state = 'recover'; e.st = 0 }
        if (t > 20 && t < 45) g.player.x += side * 5 * DT
        g.w.foresight.step(frozen, DT, true)
      }
    }
    return { ...g, e }
  }

  it('one who always gets out to the same side is expected there', () => {
    for (const side of [1, -1] as const) {
      const { w, e, player } = lesson(95, side)
      expect(w.foresight.usual()?.which).toBe(side > 0 ? 'right' : 'left')
      vi.spyOn(Math, 'random').mockReturnValue(0.1)
      // He stands still now, and it goes for his side all the same
      const at = aimAt(w, e, 1)
      expect(Math.sign(at.x - player.x)).toBe(side)
      expect(Math.abs(at.x - player.x)).toBeGreaterThan(0.8)
      vi.restoreAllMocks()
    }
  })

  it('a good player short of 80 is not read', () => {
    const { w, e } = lesson(75, 1)
    vi.spyOn(Math, 'random').mockReturnValue(0.1)
    expect(Math.abs(aimAt(w, e, 1).x - w.player.x)).toBeLessThan(0.3)
  })

  it('one who mixes his ways has no usual one', () => {
    const { w } = world(95)
    const e = foe(w, 'turret', 0, -9)
    const way = [[1, 0], [-1, 0], [0, 1], [0, 0], [0, -1]]
    for (let k = 0; k < 15; k++) {
      w.player.x = MID
      w.player.z = MID
      e.state = 'tele'
      e.attack = 'lob'
      e.st = 0
      e.teleDur = 0.6
      for (let t = 0; t < 80; t++) {
        w.time += DT
        e.st += DT
        if (e.st > 0.6 && e.state === 'tele') e.state = 'recover'
        w.player.x += way[k % 5]![0]! * 3 * DT
        w.player.z += way[k % 5]![1]! * 3 * DT
        w.foresight.step({ time: w.time, player: w.player, combat: w.combat, enemies: [e] }, DT, true)
      }
    }
    expect(w.foresight.usual()).toBeNull()
  })

  it('one who slides at the same beat every time meets wind-ups of another length', () => {
    const { w } = world(95)
    const e = createBoss('scrapper', 3, MID, MID - 8, 0)
    e.awake = true
    e.offstage = false
    const lens = (): number[] => Array.from({ length: 12 }, () => { startBossAttack(w, e, 'charge'); return e.teleDur })
    expect(new Set(lens()).size).toBe(1)
    for (let k = 0; k < 6; k++) {
      startBossAttack(w, e, 'charge')
      const len = e.teleDur
      for (let t = 0; t < 90; t++) {
        w.time += DT
        e.st += DT
        ;(w.combat as { slideT: number }).slideT = Math.abs(e.st - len * 0.8) < 0.1 ? 0.2 : 0
        if (e.st > len) e.state = 'recover'
        w.foresight.step({ time: w.time, player: w.player, combat: w.combat, enemies: [e] }, DT, true)
      }
    }
    const after = lens()
    expect(new Set(after).size).toBeGreaterThan(6)
    // (…of the length an expert is given)
    startBossAttack(world(null).w, e, 'charge')
    e.teleDur = warned(w, e, e.teleDur)
    for (const t of after) {
      expect(t / e.teleDur).toBeGreaterThan(0.9)
      expect(t / e.teleDur).toBeLessThan(1.3)
    }
  })
})

describe('a real dodge', () => {
  const count = (w: { foresight: Foresight }): number => w.foresight.meter.counts.dodges

  it('out of a marked spot he stood in: yes. Never in it: no', () => {
    const a = world(50)
    const e = foe(a.w, 'turret', 0, -9)
    a.markers.spawn(MID, MID, 1.9, 0.8, e)
    a.step(5, 0, 60)
    expect(count(a.w)).toBe(1)
    const b = world(50)
    b.markers.spawn(MID + 8, MID, 1.9, 0.8, foe(b.w, 'turret', 0, -9))
    b.step(0, 0, 60)
    expect(count(b.w)).toBe(0)
  })

  it('struck, or still standing in it: no', () => {
    const a = world(50)
    const e = foe(a.w, 'turret', 0, -9)
    a.markers.spawn(MID, MID, 1.9, 0.8, e)
    a.step(0, 0, 47)
    a.w.foresight.answer('hit', e, false)
    a.step(5, 0, 10)
    expect(count(a.w)).toBe(0)
    expect(a.w.foresight.meter.counts.hits).toBe(1)
  })

  it('a lane he left as the machine ran down it: yes', () => {
    const { w, step, markers } = world(50)
    const e = foe(w, 'turret', 0, -9)
    for (let t = 0; t < 30; t++) { markers.aim(e, MID, MID - 6, 0, t / 29, { long: 12, half: 0.8 }); step() }
    for (let t = 0; t < 40; t++) { markers.keep(e); step(4, 0) }
    step(0, 0, 20)
    expect(count(w)).toBe(1)
  })

  it('slid through a blow: yes, and a burst of three is one dodge', () => {
    const { w, step } = world(50)
    const e = foe(w, 'trooper', 0, -9)
    step()
    for (let k = 0; k < 3; k++) { w.foresight.answer('miss', e, true); step(0, 0, 8) }
    expect(count(w)).toBe(1)
    w.foresight.answer('miss', e, false)
    step(0, 0, 60)
    w.foresight.answer('miss', e, false)
    expect(count(w)).toBe(1)
  })
})
