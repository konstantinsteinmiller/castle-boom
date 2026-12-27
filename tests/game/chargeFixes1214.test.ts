// @vitest-environment jsdom
// 2026-12-14, after the playtest-flaws round and an NG+ report:
//  - The Overload (violet) had no perfect window, so it never critted on
//    timing: with Perfect Timing ranks a gold full charge outhit it. It has
//    its own window now; a late one sits between a perfect full charge and a
//    perfect Overload.
//  - A charged shot let go mid-slide, mid-block or mid-jolt vanished; it is
//    kept for CHARGE_KEEP and fires the moment Flux may act.
//  - A spy cam takes the lock-on only with the crosshair on it.
//  - The Store room's chest brings a violet and two green drones that hold
//    no door.
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/game/audio/sfx', () => ({ sfx: () => {} }))
vi.mock('@/use/useAds', () => ({ showMidgameAd: async () => {} }))
vi.mock('@/use/useAdGate', () => ({ canShowInterstitial: () => false, markInterstitialShown: () => {} }))
vi.mock('@/use/useCrazyGames', () => ({ triggerHappytime: () => {} }))
vi.mock('@/game/engine/app', () => ({ app: { setMode: () => {}, setWanted: () => {} } }))
vi.mock('@/game/fx/markers', async (orig) => {
  const { Mesh, Group } = await import('three')
  return { ...(await orig<object>()), makeBlobShadow: () => new Mesh(), makeTeleRing: () => new Group(), setTeleRing: () => {} }
})
vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})

import { baseStats, chargeInfo, chargeMul, CHARGE_L2, OVERLOAD_EXTRA, PERFECT_DELAY, PERFECT_LEN } from '@/game/sim/stats'
import { Mission, CHARGE_KEEP, spyCamLockable, SPYCAM_KEEP_ANG, SPYCAM_LOCK_ANG, type MissionSetup } from '@/game/sim/mission'
import { BOSS_INTRO_T, createBoss } from '@/game/sim/bosses'
import { createEnemy } from '@/game/sim/enemies'
import { TUTORIAL_HP_MUL } from '@/game/sim/spawn'
import { roomEmpty, planWalkthrough } from '@/game/sim/walkthrough'
import { roomAt } from '@/game/sim/lessons'
import { createInput, consumeEdges } from '@/game/engine/input'
import { SECTORS } from '@/game/data/regions'
import { hud } from '@/game/state/hud'
import { generateWakeUpCall } from '@/game/world/stages/tutorial'
import { createNav } from '@/game/world/nav'
import { CELL, type MapData } from '@/game/world/levelGen'
import type { Enemy } from '@/game/sim/world'
import { ChestLift, storeLiftSpot, fullyIn, LIFT_TOP, LIFT_WARN, LIFT_RISE } from '@/game/sim/chestLift'
import { Scene } from 'three'

const DT = 1 / 60
const noop = (): void => {}

describe('the Overload\'s perfect release', () => {
  const s = { ...baseStats(), giga: true }
  const l3 = CHARGE_L2 + OVERLOAD_EXTRA

  it('has its own window, as long as the full charge\'s, a beat after it arrives', () => {
    expect(chargeInfo(l3 + PERFECT_DELAY / 2, s)).toMatchObject({ level: 3, perfect: false, late: false })
    expect(chargeInfo(l3 + PERFECT_DELAY + PERFECT_LEN / 2, s)).toMatchObject({ level: 3, perfect: true })
    expect(chargeInfo(l3 + PERFECT_DELAY + PERFECT_LEN + 0.05, s)).toMatchObject({ level: 3, perfect: false, late: true })
    // The full charge's own window is unchanged.
    expect(chargeInfo(CHARGE_L2 + PERFECT_DELAY + 0.1, s)).toMatchObject({ level: 2, perfect: true })
    expect(chargeInfo(CHARGE_L2 + 1, s)).toMatchObject({ level: 2, perfect: false, late: true })
  })

  it('perfect Overload > late Overload > perfect full charge, at every crit multiplier', () => {
    for (const c of [1.5, 1.75, 2, 2.25, 2.5, 3, 4]) {
      const perfect3 = chargeMul(3, true, false, c)
      const late3 = chargeMul(3, false, false, c)
      const lucky3 = chargeMul(3, false, true, c)
      const perfect2 = chargeMul(2, true, false, c)
      expect(perfect3).toBeGreaterThan(late3)
      expect(late3).toBeGreaterThan(perfect2)
      // A lucky crit on a late one is never above a perfect one.
      expect(lucky3).toBeLessThanOrEqual(perfect3)
      expect(lucky3).toBeGreaterThan(perfect2)
    }
    // The rest as before: half 2.2, full 4, a crit times critMul.
    expect(chargeMul(1, false, false, 2)).toBe(2.2)
    expect(chargeMul(2, false, false, 2)).toBe(4)
    expect(chargeMul(2, false, true, 2)).toBe(8)
    expect(chargeMul(3, false, false, 1.5)).toBe(7)
  })
})

/** A Mission with a bare floor, its shots recorded (as tests/game/bossCharged's). */
const mission = (stats = { ...baseStats(), giga: true }) => {
  const sector = SECTORS[0]!
  const setup: MissionSetup = { sector: sector.id, seed: 1, rooms: 1, boss: false, enemyLevel: 1, encounters: sector.encounters, stats }
  const input = createInput()
  const m = new (Mission as unknown as new (s: MissionSetup, i: typeof input) => Mission)(setup, input)
  const W = 24
  const map = { w: W, h: W, cell: new Uint8Array(W * W).fill(1), pillars: [], room: new Int16Array(W * W), rooms: [] } as unknown as MapData
  const mid = (W / 2) * CELL
  m.map = map
  m.nav = createNav(map)
  m.player = { x: mid, z: mid, px: mid, pz: mid, vx: 0, vz: 0, yaw: 0, pitch: 0, path: null, bob: 0, bobAmp: 0, y: 0, py: 0, vy: 0, ground: true, ladder: -1, plat: -1, air: 0, safeY: 0, mantle: 0, mx: 0, mz: 0 }
  m.fx = { emit: noop, sparks: noop, flash: noop } as unknown as Mission['fx']
  const shots: Array<{ kind: string; dmg: number; crit: boolean }> = []
  Object.assign(m as object, {
    vm: { barrier: { impact: noop } }, activePellets: () => 0,
    aimShot: () => [0, 0, -1, null, null, 0], muzzle: () => [0, 1, 0], shotOpensDoor: noop, shake: noop,
    shocks: { spawn: noop }, coach: { use: noop }, makeNoise: noop,
    system: { bursts: { spawn: () => {} }, spawnPlayerShot: (kind: string, ...a: unknown[]) => { shots.push({ kind, dmg: a[6] as number, crit: a[7] as boolean }); return {} } },
    firePellet: () => shots.push({ kind: 'pellet', dmg: 0, crit: false })
  })
  hud.phase = 'play'
  const step = () => {
    ;(m as unknown as { updatePlayer(dt: number, first: boolean): void }).updatePlayer(DT, true)
    consumeEdges(input)
    m.time += DT
  }
  const hold = (secs: number) => {
    input.firePressed = true
    input.fireHeld = true
    step()
    for (let i = 0; i < Math.round(secs / DT); i++) { input.fireHeld = true; step() }
  }
  const release = () => { input.fireHeld = false; input.fireReleased = true; step() }
  return { m, shots, hold, release, step }
}

describe('a charged shot let go while Flux cannot fire', () => {
  it('fires as it was let go once the slide ends', () => {
    const { m, shots, hold, release, step } = mission()
    hold(CHARGE_L2 + OVERLOAD_EXTRA + PERFECT_DELAY + PERFECT_LEN / 2)
    m.combat.slideT = 0.3
    release()
    expect(shots.filter(s => s.kind !== 'pellet')).toEqual([])
    for (let i = 0; i < 30 && !shots.some(s => s.kind === 'charge3'); i++) { m.combat.slideT = Math.max(0, m.combat.slideT - DT); step() }
    expect(shots.find(s => s.kind === 'charge3')).toMatchObject({ crit: true })
  })

  it('is dropped when Flux still cannot act after CHARGE_KEEP', () => {
    const { m, shots, hold, release, step } = mission()
    hold(CHARGE_L2 + 0.2)
    m.combat.slideT = 5
    release()
    for (let t = 0; t < CHARGE_KEEP + 0.2; t += DT) step()
    m.combat.slideT = 0
    for (let i = 0; i < 10; i++) step()
    expect(shots.filter(s => s.kind !== 'pellet')).toEqual([])
  })

  it('a free release fires at once, as before', () => {
    const { shots, hold, release } = mission()
    hold(CHARGE_L2 + 0.2)
    release()
    expect(shots.filter(s => s.kind === 'charge2').length).toBe(1)
  })
})

describe('a spy cam and the lock-on', () => {
  it('takes it only with the crosshair on it, keeps it a little further, never while a machine fights', () => {
    expect(spyCamLockable(SPYCAM_LOCK_ANG * 0.5, false, false)).toBe(true)
    expect(spyCamLockable(SPYCAM_LOCK_ANG * 1.5, false, false)).toBe(false)
    expect(spyCamLockable(SPYCAM_LOCK_ANG * 1.5, true, false)).toBe(true)
    expect(spyCamLockable(SPYCAM_KEEP_ANG * 1.1, true, false)).toBe(false)
    expect(spyCamLockable(0, false, true)).toBe(false)
  })
})

describe('the boss entrance', () => {
  it('is 2 s long', () => {
    expect(BOSS_INTRO_T).toBe(2)
  })
})

describe('the Scrapper\'s two little clones', () => {
  const map = generateWakeUpCall(1)
  const nav = createNav(map)
  const room = map.rooms.find(r => r.role === 'boss')!
  type Spit = { stepScraplings(): void }
  const rig = (state: string) => {
    const enemies: Enemy[] = []
    const cx = (room.x0 + room.w / 2) * CELL
    const cz = (room.z0 + room.h / 2) * CELL
    const boss = createBoss('scrapper', 1, cx, cz, room.id)
    boss.state = state as Enemy['state']
    // On stage (a boss is offstage until its entrance).
    boss.offstage = false
    const m = Object.assign(Object.create(Mission.prototype) as Record<string, unknown>, {
      map, nav, enemies, player: { x: cx, y: 0, z: cz + 6 }, time: 0,
      boss, bossStarted: true, bossRoom: room, scraplingPairs: 0,
      setup: { enemyLevel: 1 },
      fx: { sparks: noop, flash: noop }, sfx: noop,
      addEnemy: (e: Enemy) => { enemies.push(e) }
    }) as unknown as Spit
    return { m, enemies, boss }
  }

  it('two more under half its health, once', () => {
    const { m, enemies, boss } = rig('engage')
    for (let k = 0; k < 3; k++) m.stepScraplings()
    expect(enemies.length).toBe(2)
    boss.phase2 = true
    boss.state = 'act'
    boss.attack = 'roar'
    for (let k = 0; k < 3; k++) m.stepScraplings()
    expect(enemies.map(e => e.kind)).toEqual(Array(4).fill('scrapling'))
    for (const e of enemies.slice(2)) {
      expect(e.attack).toBe('hop')
      expect(roomAt(map, e.tx, e.tz)).toBe(room.id)
    }
  })

  it('none during its entrance; two, once, the moment it fights, hopping out toward Flux', () => {
    const a = rig('idle')
    a.m.stepScraplings()
    expect(a.enemies.length).toBe(0)
    const b = rig('engage')
    b.m.stepScraplings()
    b.m.stepScraplings()
    expect(b.enemies.map(e => e.kind)).toEqual(['scrapling', 'scrapling'])
    for (const e of b.enemies) {
      expect(e.awake).toBe(true)
      expect(e.attack).toBe('hop')
      expect(e.y).toBeGreaterThan(1)
      expect(roomAt(map, e.tx, e.tz)).toBe(room.id)
      // A step toward Flux, one to each side of the Scrapper.
      expect(e.tz).toBeGreaterThan(b.boss.z)
    }
    expect(Math.sign(b.enemies[0]!.tx - b.boss.x)).not.toBe(Math.sign(b.enemies[1]!.tx - b.boss.x))
  })
})

describe('the Store room\'s Bulwark on its floor lift', () => {
  const map = generateWakeUpCall(1)
  const nav = createNav(map)
  const plan = planWalkthrough(map)
  const gate = plan.gates.find(g => g.steps.includes('chest'))!
  const r = map.rooms[gate.room]!
  type Guard = { chestRoomGuard(): void; stepChestLift(dt: number): void }
  const rig = (tutorial: boolean, steps = gate.steps) => {
    const enemies: Enemy[] = []
    const at = storeLiftSpot(map, nav, gate.room, gate.door)!
    const woke: Enemy[] = []
    const lift = new ChestLift(new Scene(), at[0], at[1], 0, noop, e => { e.hold = false; woke.push(e) })
    const player = { x: (r.x0 + r.w / 2) * CELL, y: 0, z: (r.z0 + r.h / 2) * CELL }
    const m = Object.assign(Object.create(Mission.prototype) as Record<string, unknown>, {
      map, nav, enemies, player, time: 0, chestLift: lift, optionalUp: false,
      setup: { tutorial, enemyLevel: 1 },
      walk: { active: true, current: { ...gate, steps } },
      addEnemy: (e: Enemy) => { enemies.push(e) }
    }) as unknown as Guard
    return { m, enemies, woke, at }
  }

  it('the lift stands in the room, clear of walls, nearer the way on than the room\'s middle', () => {
    const at = storeLiftSpot(map, nav, gate.room, gate.door)!
    expect(at).toBeTruthy()
    expect(roomAt(map, at[0], at[1])).toBe(gate.room)
    const d = map.doors[gate.door]!
    const dx = (d.i + 0.5) * CELL
    const dz = (d.j + 0.5) * CELL
    const cx = (r.x0 + r.w / 2) * CELL
    const cz = (r.z0 + r.h / 2) * CELL
    expect(Math.hypot(at[0] - dx, at[1] - dz)).toBeLessThan(Math.hypot(cx - dx, cz - dz))
  })

  it('one Bulwark rides up from under the floor and wakes; it holds no door', () => {
    const { m, enemies, woke } = rig(true)
    m.chestRoomGuard()
    expect(enemies.length).toBe(1)
    const e = enemies[0]!
    expect(e.kind).toBe('bulwark')
    // The first one ever met: a quarter less health than its kind has here.
    expect(e.maxHp).toBe(Math.round(createEnemy('bulwark', 1, 0, 0, 0).maxHp * TUTORIAL_HP_MUL * 0.75))
    expect(e.hp).toBe(e.maxHp)
    expect(e.optional).toBe(true)
    expect(e.y).toBeLessThan(-1)
    // Under the floor it is out of play.
    expect(e.offstage).toBe(true)
    expect(roomAt(map, e.x, e.z)).toBe(gate.room)
    for (let n = 0; n < 60 * (LIFT_WARN + LIFT_RISE) + 5; n++) m.stepChestLift(1 / 60)
    expect(woke).toEqual([e])
    expect(e.offstage).toBe(false)
    expect(e.y).toBeCloseTo(LIFT_TOP, 3)
    expect(roomEmpty(enemies, gate.room)).toBe(true)
    // Once only.
    m.chestRoomGuard()
    expect(enemies.length).toBe(1)
  })

  it('Flux walking all the way in starts it without the chest', () => {
    const { m, enemies } = rig(true)
    m.stepChestLift(1 / 60)
    expect(enemies.length).toBe(1)
  })

  it('not at the room\'s edge, and only in the tutorial\'s chest room', () => {
    expect(fullyIn(map, gate.room, r.x0 * CELL + 0.5, (r.z0 + r.h / 2) * CELL)).toBe(false)
    const a = rig(false)
    a.m.chestRoomGuard()
    expect(a.enemies.length).toBe(0)
    const b = rig(true, ['slide'])
    b.m.chestRoomGuard()
    expect(b.enemies.length).toBe(0)
  })
})
