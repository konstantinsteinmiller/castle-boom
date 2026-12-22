// Event-Analysis 2.8.3 (2026-12-22): what the round's data asked for.
//   - the tutorial's level-ups in the stretch where players leave: level 3
//     in the Store room, the next one at the shutter whatever the sweep;
//   - an early room's clear pays off: its last machine's bolts lie as a trail
//     toward the way on, and the next room's first machine steps into its
//     doorway and backs off as Flux comes (`sim/roomPayoff.ts`);
//   - rows for every screen from the boss to the next level, and the rows
//     that never arrived (sent at teardown) sent live;
//   - Blaze: the Depot Bulwark's parried shots 40 % softer.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const measured: string[] = []
vi.mock('@/use/useUser', () => ({ isPoki: true }))
vi.mock('@/utils/pokiPlugin', async (orig) => ({
  ...(await orig<typeof import('@/utils/pokiPlugin')>()),
  pokiMeasure: (c: string, w: string, a: string) => { measured.push(`${c}|${w}|${a}`) }
}))
vi.mock('@/game/fx/markers', async () => {
  const { Mesh, Group } = await import('three')
  return { makeBlobShadow: () => new Mesh(), makeTeleRing: () => new Group(), setTeleRing: () => {} }
})
vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), levelAtlas: () => new Texture(), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})

import { xpToNext } from '@/game/data/progression'
import { TutorialXpPace, SWEEP_BONUS } from '@/game/sim/tutorialXp'
import { generateWakeUpCall } from '@/game/world/stages/tutorial'
import { generateStage } from '@/game/world/stages'
import { BLAZE_DEPOT_RETURN } from '@/game/world/stages/blaze'
import { planWalkthrough } from '@/game/sim/walkthrough'
import { createNav, floorAt } from '@/game/world/nav'
import { landable } from '@/game/sim/pickupToss'
import { BACK_OFF_R, DoorTease, PAYOFF_ROOMS, doorCentre, ownStanding, peekSpot, planTease, teaseable, trailSpots } from '@/game/sim/roomPayoff'
import { createEnemy, updateEnemy } from '@/game/sim/enemies'
import { BANNER_HOLD } from '@/game/state/banner'
import { measureProblem } from '@/utils/pokiPlugin'
import * as log from '@/game/playtestLog'
import type { Enemy, World } from '@/game/sim/world'
import type { Quest } from '@/game/data/quests'

const map = generateWakeUpCall(1)
const nav = createNav(map)
const plan = planWalkthrough(map)
const gate = (room: number) => plan.gates.find(g => g.room === room)!
const door = (room: number) => map.doors[gate(room).door]!
const centre = (room: number): [number, number] => {
  const r = map.rooms[room]!
  return [(r.x0 + r.w / 2) * 3, (r.z0 + r.h / 2) * 3]
}

describe('the tutorial level-ups, placed in the leak window', () => {
  it('level 2 at the Hardhat, 3 in the Store room, the next at the shutter (no sweep needed)', () => {
    const p = new TutorialXpPace(1)
    expect(p.firstHardhat(1, 10)).toBe(xpToNext(1) - 10)
    expect(p.storeRoom(2, 4)).toBe(xpToNext(2) - 4)
    expect(p.beforeBoss(3, 0)).toBe(xpToNext(3))
    // Kills in between still bank, a point short of the next level.
    expect(p.give(4, 0, xpToNext(4) * 2)).toBe(xpToNext(4) - 1)
    expect(p.release()).toBe(xpToNext(4) * 2 - (xpToNext(4) - 1))
  })

  it('a full sweep pays bolts on top', () => {
    expect(SWEEP_BONUS).toBeGreaterThan(0)
  })
})

describe('an early room’s payoff', () => {
  it('pays in the walkthrough’s first five rooms (the Store room has no machine)', () => {
    expect(PAYOFF_ROOMS).toBe(5)
    expect(plan.path.slice(0, PAYOFF_ROOMS)).toEqual([0, 1, 2, 3, 4])
  })

  it('the ROOM CLEARED card is short: nothing waits on it', () => {
    expect(BANNER_HOLD.roomCleared).toBeLessThan(BANNER_HOLD.bossDown)
  })

  it('a trail of bolt spots runs from the wreck toward the room’s door, every one on its floor', () => {
    for (const room of [0, 2, 3, 4]) {
      const [sx, sz] = centre(room)
      const d = door(room)
      const spots = trailSpots(nav, sx, sz, room, d)
      expect(spots.length, `room ${room}`).toBeGreaterThanOrEqual(3)
      const [dx, dz] = doorCentre(d)
      let last = Math.hypot(dx - sx, dz - sz)
      for (const [x, z] of spots) {
        expect(landable(nav, x, z, floorAt(nav, sx, sz), room)).toBe(true)
        const left = Math.hypot(dx - x, dz - z)
        expect(left).toBeLessThan(last)
        last = left
      }
    }
  })

  it('a wreck at the door leaves no trail (the usual scatter)', () => {
    const d = door(2)
    const [dx, dz] = doorCentre(d)
    expect(trailSpots(nav, dx - 1, dz, 2, d)).toEqual([])
  })

  it('a spy cam, a bonus or an optional machine never holds the clear', () => {
    const cam = createEnemy('heli', 1, ...centre(1), 1)
    cam.spyCam = true
    expect(ownStanding([cam], 1)).toBe(false)
    const hard = createEnemy('hardhat', 1, ...centre(2), 2)
    expect(ownStanding([cam, hard], 2)).toBe(true)
    hard.state = 'dead'
    expect(ownStanding([cam, hard], 2)).toBe(false)
  })
})

describe('the doorway teaser', () => {
  /** A sleeping machine in room `room` at its centre. */
  const sleeper = (kind: Parameters<typeof createEnemy>[0], room: number): Enemy => createEnemy(kind, 1, ...centre(room), room)

  it('stands a cell and a half into the next room, on the door’s line', () => {
    const d = door(1)
    const s = peekSpot(nav, map, d, 2)!
    expect(s).not.toBeNull()
    expect(map.room[Math.floor(s[1] / 3) * map.w + Math.floor(s[0] / 3)]).toBe(2)
    expect(s[1]).toBeCloseTo(doorCentre(d)[1])
  })

  it('picks the next room’s machine that can walk there; a turret is only heard', () => {
    const hard = sleeper('hardhat', 2)
    const t = planTease(nav, map, [hard], door(1), 2)
    expect(t.kind).toBe('peek')
    const turret = sleeper('turret', 4)
    expect(teaseable(turret)).toBe(false)
    expect(planTease(nav, map, [turret], door(3), 4)).toMatchObject({ kind: 'heard', e: turret })
    // A spy cam is no teaser (it is held where it hangs).
    const cam = sleeper('heli', 2)
    cam.spyCam = true
    cam.hold = true
    expect(planTease(nav, map, [cam], door(1), 2)).toMatchObject({ kind: 'heard', e: null })
  })

  it('walks out, looks through the doorway, backs off as Flux comes, then is its own again', () => {
    const e = sleeper('trooper', 3)
    const t = planTease(nav, map, [e], door(2), 3)
    if (t.kind !== 'peek') throw new Error('no peek')
    const w = { map, nav, time: 0, player: { x: 0, z: 0, yaw: 0, pitch: 0 }, enemies: [e] } as unknown as World
    // Flux far back in the salvage bay, in sight of the doorway.
    const [fx, fz] = centre(2)
    w.player.x = fx - 6
    w.player.z = fz
    const tease = new DoorTease(t)
    const phases: string[] = []
    for (let n = 0; n < 60 * 12 && tease.phase !== 'wait'; n++) {
      updateEnemy(w, e, 1 / 60)
      const ph = tease.update(w.player.x, w.player.z, 2)
      if (ph) phases.push(ph)
    }
    expect(phases).toEqual(['wait'])
    // It did not wake on seeing him.
    expect(e.awake).toBe(false)
    expect(Math.hypot(e.x - t.spot[0], e.z - t.spot[1])).toBeLessThan(0.25)
    // He comes: it backs off home.
    w.player.x = t.spot[0] - (BACK_OFF_R - 1)
    w.player.z = t.spot[1]
    for (let n = 0; n < 60 * 12 && tease.phase !== 'done'; n++) {
      updateEnemy(w, e, 1 / 60)
      const ph = tease.update(w.player.x, w.player.z, 2)
      if (ph) phases.push(ph)
    }
    expect(phases).toEqual(['wait', 'back', 'done'])
    expect(Math.hypot(e.x - t.home[0], e.z - t.home[1])).toBeLessThan(0.25)
    expect(e.tease).toBeUndefined()
  })

  it('a hit or a wake ends it at once', () => {
    const e = sleeper('hardhat', 2)
    const t = planTease(nav, map, [e], door(1), 2)
    if (t.kind !== 'peek') throw new Error('no peek')
    const tease = new DoorTease(t)
    e.awake = true
    expect(tease.update(0, 0, 1)).toBe('done')
    expect(e.tease).toBeUndefined()
  })
})

describe('the rows from the boss to the next level', () => {
  const quest = (over: Partial<Quest> = {}): Quest => ({
    id: 'q', kind: 'story', template: 'tutorial', sector: 'scrapyard', seed: 1, level: 1, target: null, count: 0, rooms: 12,
    reward: { xp: 0, bolts: 0, rarityBias: 0 }, ...over
  } as Quest)
  beforeEach(() => {
    measured.length = 0
    log.__resetPlaytestLog()
  })

  it('one row per screen, by the mission it follows, each a row the SDK takes', () => {
    log.missionStart(quest(), false)
    log.weaponLessonDone(24)
    log.beamOutRow('start')
    log.beamOutRow('end')
    log.missionEnd('clear', 500, 1, 2)
    log.resultsShown(true)
    log.debriefShown()
    log.labReached()
    log.levelPick(4, 'hp')
    log.levelDeployed(quest({ template: 'stage', sector: 'blaze' }))
    // Twice is once (a screen reopened).
    log.resultsShown(true)
    const rows = measured.filter(r => /^(after|level-pick|deploy)\|/.test(r))
    expect(rows).toEqual([
      'after|tutorial-weapon-u30s|start', 'after|tutorial-weapon-u30s|complete',
      'after|tutorial-beamout-start|start', 'after|tutorial-beamout-start|complete',
      'after|tutorial-beamout-end|start', 'after|tutorial-beamout-end|complete',
      'after|tutorial-results-clear|start', 'after|tutorial-results-clear|complete',
      'after|tutorial-debrief|start', 'after|tutorial-debrief|complete',
      'after|tutorial-lab|start', 'after|tutorial-lab|complete',
      'level-pick|lv4-hp|start', 'level-pick|lv4-hp|complete',
      'deploy|blaze|start', 'deploy|blaze|complete'
    ])
    for (const r of measured) {
      const [c, w, a] = r.split('|')
      expect(measureProblem(c!, w!, a!), r).toBeNull()
    }
  })

  it('the teardown rows’ news goes live: the loading’s end, each level, each Master', () => {
    log.bootLoaded(6.2)
    log.bootLoaded(9) // once a page
    log.levelReached(2)
    log.levelReached(2)
    log.levelReached(3)
    log.mastersReached(1)
    expect(measured).toEqual([
      'boot|loaded-u8s|start', 'boot|loaded-u8s|complete',
      'peak-level|lv2|start', 'peak-level|lv2|complete',
      'peak-level|lv3|start', 'peak-level|lv3|complete',
      'peak-masters|m1|start', 'peak-masters|m1|complete'
    ])
    for (const r of measured) {
      const [c, w, a] = r.split('|')
      expect(measureProblem(c!, w!, a!), r).toBeNull()
    }
  })
})

describe('Blaze: a gentler first run', () => {
  it('the Depot’s Bulwark sends its parried shots back 40 % softer', () => {
    const blaze = generateStage('blaze', 1)
    const posts = blaze.terrain!.foes.filter(f => f.kind === 'bulwark' && f.room === 0)
    expect(posts).toHaveLength(1)
    expect(posts[0]!.returnMul).toBe(BLAZE_DEPOT_RETURN)
    expect(BLAZE_DEPOT_RETURN).toBeCloseTo(0.6)
    // Only there: the Bulwarks of the other stages keep their full return.
    for (const s of ['cryo', 'volt'] as const) {
      for (const f of generateStage(s, 1).terrain?.foes ?? []) if (f.kind === 'bulwark') expect(f.returnMul).toBeUndefined()
    }
  })
})
