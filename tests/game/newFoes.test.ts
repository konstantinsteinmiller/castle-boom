// @vitest-environment jsdom
// The Shade and the Bulwark (owner, 2026-12-21): a black Flux with a laser
// saber that leaps in and slashes (blockable for a fifth, a perfect block
// stuns it), and a red guard droid that fires one shot an attack and parries
// half of Flux's shots back at him (three in four charged ones) — never a
// special weapon's, never from up close.
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/game/audio/sfx', () => ({ sfx: () => {} }))
vi.mock('@/game/fx/markers', async () => {
  const { Mesh, Group } = await import('three')
  return { makeBlobShadow: () => new Mesh(), makeTeleRing: () => new Group(), setTeleRing: () => {}, ShockRings: class {}, TargetArrow: class {} }
})
vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})

import {
  createEnemy, updateEnemy, syncEnemyVisual, bulwarkParries, BULWARK_CLOSE, BULWARK_PARRY, BULWARK_PARRY_CHARGED,
  SHADE_LEAP_MIN, SHADE_LEAP_MAX, SHADE_LAND_DMG, SHADE_REACH, SHADE_DASH_HALF, SHADE_DASH_TIP, SHADE_DASH_TELE, shadeLeaping, SCRAPLING_SCALE, SCRAPLING_HITS, SCRAPLING_REACH, SCRAPLING_HOP_T, scraplingHit,
  BULWARK_PARRY_ANIM, bulwarkShove
} from '@/game/sim/enemies'
import { BLOCK_CUT, LIGHT_BLOCK_CUT, blockCut } from '@/game/sim/combat'
import { GAIT, TAU, frac } from '@/game/models/motion'
import { Vector3 } from 'three'
import { weakSpotAt } from '@/game/data/weakspots'
import { ENEMY_REACH } from '@/game/sim/attackReach'
import { createNav } from '@/game/world/nav'
import { CELL, type MapData, type Room } from '@/game/world/levelGen'
import type { Enemy, World } from '@/game/sim/world'
import { buildEnemyRig, BASE_COLORS } from '@/game/models/enemies'
import en from '@/i18n/locales/en'

const DT = 1 / 60
const W = 40
const ROOM = { id: 0, x0: 2, z0: 2, w: 36, h: 36, depth: 0, parent: -1, children: [], role: 'fight', door: -1, cells: [] } as unknown as Room
const stubs = (): unknown => new Proxy({}, { get: () => () => {} })

type Hit = { e: Enemy; dmg: number; o: { blockable: boolean; kind: string; light?: boolean } }
const world = (answer: 'hit' | 'parry' = 'hit') => {
  const cell = new Uint8Array(W * W).fill(1)
  const map = { w: W, h: W, cell, pillars: [], room: new Int16Array(W * W), navBlock: new Uint8Array(W * W), rooms: [ROOM] } as unknown as MapData
  const hits: Hit[] = []
  const shots: number[] = []
  const noop = (): void => {}
  const w = {
    map, nav: createNav(map), time: 0,
    // Mid-cell: a line along a cell edge clips the corner posts (`hasLineOfSight`).
    player: { x: 20.5 * CELL, z: 20.5 * CELL, y: 0, yaw: 0, pitch: 0 },
    combat: { iframes: 1e9 } as World['combat'],
    enemies: [] as Enemy[],
    fx: stubs(), markers: { spawn: noop, lane: noop, aim: noop, keep: noop }, shocks: stubs(),
    fireEnemyShot: (_e: Enemy, ..._a: number[]) => { shots.push(w.time) },
    lobShell: noop, spawnWave: noop, spawnRing: noop, fireOrb: noop, pull: noop, slowPlayer: noop,
    spawnEnemy: noop, shake: noop, sfx: noop,
    // Mission.hitPlayer's parry stuns a melee attacker: the stub does the same.
    hitPlayer: (e: Enemy, dmg: number, o: Hit['o']) => {
      hits.push({ e, dmg, o })
      if (answer === 'parry') { e.state = 'stun'; e.st = 0; e.stunT = 1.6 }
      return answer
    }
  } as unknown as World
  return { w, hits, shots }
}

const foe = (w: World, kind: 'shade' | 'bulwark' | 'scrapling', x: number, z: number): Enemy => {
  const e = createEnemy(kind, 5, x, z, 0)
  e.awake = true
  e.state = 'engage'
  e.cd = 0
  e.yaw = Math.atan2(w.player.x - x, w.player.z - z)
  w.enemies.push(e)
  return e
}

const run = (w: World, e: Enemy, s: number, each?: () => void): void => {
  for (let t = 0; t < s; t += DT) {
    w.time += DT
    updateEnemy(w, e, DT)
    each?.()
  }
}

describe('the Shade', () => {
  it('leaps in from range, landing in reach, never on him', () => {
    const { w } = world()
    const e = foe(w, 'shade', w.player.x - 8, w.player.z)
    let leapt = false
    let top = 0
    run(w, e, 2, () => {
      if (e.attack === 'leap' && e.state === 'act') leapt = true
      top = Math.max(top, e.y)
    })
    expect(leapt).toBe(true)
    expect(top).toBeGreaterThan(1)
    const d = Math.hypot(w.player.x - e.x, w.player.z - e.z)
    expect(d).toBeLessThan(SHADE_REACH + 0.6)
    expect(d).toBeGreaterThan(0.8)
    expect(e.y).toBe(0)
    expect(SHADE_LEAP_MIN).toBeLessThan(8)
  })

  /** Its next leap at a Flux `each` moves; what the landing did. */
  const leapAt = (dist: number, answer: 'hit' | 'parry', each: (w: World, e: Enemy, left: number) => void) => {
    const { w, hits } = world(answer)
    const e = foe(w, 'shade', w.player.x - dist, w.player.z)
    e.shade!.leapCd = 0
    let flown = false
    for (let t = 0; t < 2.5 && !(flown && !shadeLeaping(e)); t += DT) {
      w.time += DT
      updateEnemy(w, e, DT)
      if (shadeLeaping(e)) {
        flown = true
        expect(e.teleRed).toBe(false)
        each(w, e, e.teleDur - e.st)
      }
    }
    return { e, hits, flown }
  }

  it('leaps from further away, and lands with a weak blow the shield takes 90 % of', () => {
    expect(SHADE_LEAP_MAX).toBeGreaterThanOrEqual(15)
    const { e, hits, flown } = leapAt(15, 'hit', () => {})
    expect(flown).toBe(true)
    expect(hits.length).toBe(1)
    expect(hits[0]!.o).toMatchObject({ blockable: true, light: true, kind: 'melee' })
    expect(hits[0]!.dmg).toBeCloseTo(e.dmg * SHADE_LAND_DMG)
    expect(SHADE_LAND_DMG).toBeLessThanOrEqual(0.5)
    expect(LIGHT_BLOCK_CUT).toBe(0.9)
    expect(blockCut(hits[0]!.o, true)).toBe(0.9)
  })

  it('walking away does not save him from the landing; a slide does', () => {
    for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0]] as const) {
      const walked = leapAt(9, 'hit', w => { w.player.x += dx * 4.7 * DT; w.player.z += dz * 4.7 * DT })
      expect(walked.hits.length, `walking ${dx},${dz}`).toBe(1)
    }
    // A slide (~14 m/s) sideways as it comes down.
    const slid = leapAt(9, 'hit', (w, _e, left) => { if (left < 0.24) w.player.z += 14 * DT })
    expect(slid.hits.length).toBe(0)
  })

  it('a perfect block on the landing stuns it', () => {
    const { e, hits } = leapAt(9, 'parry', () => {})
    expect(hits.length).toBe(1)
    expect(e.state).toBe('stun')
  })

  /** Its next dash (#235) at a Flux `each` moves once the lane lies. */
  const dashAt = (dist: number, answer: 'hit' | 'parry', each: (w: World, e: Enemy) => void) => {
    const { w, hits } = world(answer)
    const lanes: number[][] = []
    const keep = w.markers.lane
    w.markers.lane = ((...a: unknown[]) => { lanes.push(a.slice(0, 6) as number[]); return (keep as unknown as (...q: unknown[]) => void)?.apply(w.markers, a) }) as typeof w.markers.lane
    const e = foe(w, 'shade', w.player.x - dist, w.player.z)
    e.shade!.leapCd = 0
    e.shade!.dash = true
    const x0 = e.x
    let far = 0
    for (let t = 0; t < 2.5 && !(lanes.length && e.state === 'recover'); t += DT) {
      w.time += DT
      updateEnemy(w, e, DT)
      far = Math.max(far, e.x - x0)
      if (lanes.length) { expect(e.teleRed).toBe(false); each(w, e) }
      if (e.state === 'stun') break
    }
    return { e, hits, lanes, far }
  }

  it('dashes down a lane, saber ahead, and runs through a Flux who stands still or backs away', () => {
    for (const back of [0, 1]) {
      const { hits, lanes, far } = dashAt(8, 'hit', w => { w.player.x += back * 4.7 * DT })
      expect(hits.length, `back ${back}`).toBe(1)
      expect(hits[0]!.o).toMatchObject({ blockable: true, kind: 'melee' })
      expect(lanes.length).toBe(1)
      const [x0, , x1, , half, dur] = lanes[0]!
      expect(half).toBe(SHADE_DASH_HALF)
      expect(dur).toBeGreaterThan(SHADE_DASH_TELE)
      // The lane is as long as the blade's way: past him, no further.
      expect(x1! - x0!).toBeCloseTo(far + SHADE_DASH_TIP - 0.5, 0)
      expect(far).toBeGreaterThan(8)
    }
  })

  it('a step aside or a slide late in its wind-up is out of the dash; a perfect block stuns it', () => {
    for (const s of [1, -1]) {
      expect(dashAt(8, 'hit', w => { w.player.z += s * 4.7 * DT }).hits.length, `walk ${s}`).toBe(0)
      let left = 0.2
      expect(dashAt(8, 'hit', (w, e) => { if ((e.state === 'act' || e.st > SHADE_DASH_TELE - 0.1) && (left -= DT) > 0) w.player.z += s * 14 * DT }).hits.length, `slide ${s}`).toBe(0)
    }
    const { e, hits } = dashAt(8, 'parry', () => {})
    expect(hits.length).toBe(1)
    expect(e.state).toBe('stun')
  })

  it('leap and dash take turns from range', () => {
    const { w } = world()
    const e = foe(w, 'shade', w.player.x - 9, w.player.z)
    const seen: string[] = []
    run(w, e, 14, () => {
      const a = shadeLeaping(e) ? 'leap' : e.attack === 'dash' && e.state === 'tele' ? 'dash' : ''
      if (a && seen.at(-1) !== a) seen.push(a)
      if (e.state === 'recover' && Math.hypot(e.x - w.player.x, e.z - w.player.z) < 8) { e.x = w.player.x - 9; e.z = w.player.z; e.cd = 9; e.shade!.leapCd = 0 }
    })
    expect(seen.slice(0, 3)).toEqual(['leap', 'dash', 'leap'])
  })

  it('jogs on its legs: long strides, feet planted, both arms swinging', () => {
    const { w } = world()
    const e = foe(w, 'shade', w.player.x - 14, w.player.z)
    e.shade!.leapCd = 99
    run(w, e, 0.6)
    const s0 = e.mo.stride
    const x0 = e.x
    const beta = GAIT.shade!.beta
    let slip = 0
    let prev: { l: string; p: Vector3 } | null = null
    const swing: Record<string, number[]> = { hipL: [], hipR: [], shoulderL: [], shoulderR: [] }
    run(w, e, 2, () => {
      syncEnemyVisual(e, 1, w.time)
      e.root.updateMatrixWorld(true)
      for (const k in swing) swing[k]!.push(e.rig.bones[k]!.rotation.x)
      const u = frac(e.mo.phase / TAU)
      if (u > beta && u < 0.5) { prev = null; return }
      const l = u < beta ? 'L' : u - 0.5 < beta ? 'R' : ''
      if (!l) { prev = null; return }
      const p = e.rig.bones[`hip${l}`]!.localToWorld(new Vector3(0, -GAIT.shade!.L, 0))
      if (prev && prev.l === l) slip += Math.abs(p.x - prev.p.x)
      prev = { l, p }
    })
    const dist = e.x - x0
    expect(dist).toBeGreaterThan(5)
    // A stride a player can see: over a metre, under three a second.
    expect(dist / ((e.mo.stride - s0) / TAU)).toBeGreaterThan(1.1)
    expect(slip / dist).toBeLessThan(0.12)
    const range = (k: string): number => Math.max(...swing[k]!) - Math.min(...swing[k]!)
    expect(range('hipL')).toBeGreaterThan(1)
    expect(range('hipR')).toBeGreaterThan(1)
    expect(range('shoulderL')).toBeGreaterThan(0.5)
    expect(range('shoulderR')).toBeGreaterThan(0.4)
  })

  it('slashes twice a run, each a blockable melee hit behind an orange ring', () => {
    const { w, hits } = world()
    const e = foe(w, 'shade', w.player.x - 1.8, w.player.z)
    let red = false
    run(w, e, 1.6, () => { if (e.state === 'tele' && e.teleRed) red = true })
    expect(red).toBe(false)
    expect(hits.length).toBe(2)
    for (const h of hits) expect(h.o).toMatchObject({ blockable: true, kind: 'melee' })
    // Blocked, a slash takes a quarter.
    expect(1 - BLOCK_CUT).toBeCloseTo(0.25)
  })

  it('a perfect block stuns it: the combo stops there', () => {
    const { w, hits } = world('parry')
    const e = foe(w, 'shade', w.player.x - 1.8, w.player.z)
    run(w, e, 1.2)
    expect(hits.length).toBe(1)
    expect(e.state).toBe('stun')
  })

  it('wears Flux\'s rig in black with a saber, and poses in every act', () => {
    const r = buildEnemyRig('shade', BASE_COLORS.shade)
    expect(r.bones.shoulderR).toBeDefined()
    expect(r.bones.head).toBeDefined()
    const { w } = world()
    const e = foe(w, 'shade', w.player.x - 8, w.player.z)
    run(w, e, 2.5, () => syncEnemyVisual(e, 1, w.time))
    expect(Number.isFinite(e.rig.root.scale.y)).toBe(true)
  })
})

describe('the Bulwark', () => {
  it('fires ONE shot an attack', () => {
    const { w, shots } = world()
    const e = foe(w, 'bulwark', w.player.x - 7, w.player.z)
    run(w, e, 1.4)
    expect(shots.length).toBe(1)
  })

  it('parries half the quick shots and three in four charged ones, from the front', () => {
    const { w } = world()
    const e = foe(w, 'bulwark', w.player.x - 7, w.player.z)
    const P = w.player
    expect(bulwarkParries(e, 0, false, P.x, P.z, P.x, P.z, BULWARK_PARRY - 0.01)).toBe(true)
    expect(bulwarkParries(e, 0, false, P.x, P.z, P.x, P.z, BULWARK_PARRY + 0.01)).toBe(false)
    expect(bulwarkParries(e, 1, false, P.x, P.z, P.x, P.z, BULWARK_PARRY_CHARGED - 0.01)).toBe(true)
    expect(bulwarkParries(e, 3, false, P.x, P.z, P.x, P.z, BULWARK_PARRY_CHARGED + 0.01)).toBe(false)
    expect(BULWARK_PARRY).toBe(0.5)
    expect(BULWARK_PARRY_CHARGED).toBe(0.75)
  })

  it('never parries a special weapon, a shot from behind, mid-shot, stunned, asleep, or from up close', () => {
    const { w } = world()
    const e = foe(w, 'bulwark', w.player.x - 7, w.player.z)
    const P = w.player
    expect(bulwarkParries(e, 0, true, P.x, P.z, P.x, P.z, 0)).toBe(false)
    expect(bulwarkParries(e, 0, false, e.x - 5, e.z, P.x, P.z, 0)).toBe(false)
    expect(bulwarkParries(e, 0, false, P.x, P.z, e.x + BULWARK_CLOSE - 0.2, e.z, 0)).toBe(false)
    e.state = 'act'
    expect(bulwarkParries(e, 0, false, P.x, P.z, P.x, P.z, 0)).toBe(false)
    e.state = 'stun'
    expect(bulwarkParries(e, 0, false, P.x, P.z, P.x, P.z, 0)).toBe(false)
    e.state = 'engage'
    e.awake = false
    expect(bulwarkParries(e, 0, false, P.x, P.z, P.x, P.z, 0)).toBe(false)
  })

  it('stands on the Shield Trooper\'s skeleton and poses with its shield up', () => {
    const r = buildEnemyRig('bulwark', BASE_COLORS.bulwark)
    for (const b of ['hips', 'chest', 'head', 'shoulderL', 'elbowL', 'shoulderR', 'elbowR', 'hipL', 'kneeL', 'hipR', 'kneeR']) expect(r.bones[b]).toBeDefined()
    const { w } = world()
    const e = foe(w, 'bulwark', w.player.x - 7, w.player.z)
    expect(e.guard).toBe(1)
    run(w, e, 1, () => syncEnemyVisual(e, 1, w.time))
  })
})

describe('the Bulwark\'s parry shove', () => {
  it('punches out fast, eases back, and is over when its time is', () => {
    expect(bulwarkShove(0)).toBe(0)
    expect(bulwarkShove(BULWARK_PARRY_ANIM)).toBeCloseTo(0, 5)
    expect(bulwarkShove(BULWARK_PARRY_ANIM * 0.7)).toBeCloseTo(1, 5)
    expect(bulwarkShove(BULWARK_PARRY_ANIM * 0.2)).toBeLessThan(0.3)
  })

  it('a parried-back shot starts it; the pose bends the shield arm', () => {
    const { w } = world()
    const e = foe(w, 'bulwark', 20.5 * CELL, 15.5 * CELL)
    syncEnemyVisual(e, 1, 0)
    const rest = e.rig.bones.shoulderL!.quaternion.clone()
    e.parryAnim = BULWARK_PARRY_ANIM * 0.7
    syncEnemyVisual(e, 1, 0)
    expect(e.rig.bones.shoulderL!.quaternion.angleTo(rest)).toBeGreaterThan(0.2)
    run(w, e, BULWARK_PARRY_ANIM)
    expect(e.parryAnim).toBe(0)
  })
})

describe('the Scrapling', () => {
  it('one charged shot or a weapon puts it down; quick shots take ten', () => {
    const e = { hp: 40, maxHp: 40 }
    expect(scraplingHit(e, 1, false)).toBe(40)
    expect(scraplingHit(e, 0, true)).toBe(40)
    let n = 0
    while (e.hp > 0) { e.hp -= scraplingHit(e, 0, false); n++ }
    expect(n).toBe(SCRAPLING_HITS)
  })

  it('its head is where the head shot lands', () => {
    const { w } = world()
    const e = foe(w, 'scrapling', 20.5 * CELL, 15.5 * CELL)
    syncEnemyVisual(e, 1, DT, 0)
    e.root.updateMatrixWorld(true)
    const spot = weakSpotAt(e, { x: 0, y: 0, z: 0, r: 0 })
    const neck = e.rig.bones.head!.getWorldPosition(new Vector3())
    expect(spot.y - neck.y).toBeGreaterThan(0)
    expect(spot.y - neck.y).toBeLessThan(0.12)
    expect(Math.hypot(spot.x - neck.x, spot.z - neck.z)).toBeLessThan(0.12)
  })

  it('wears the Scrapper\'s rig at a Rotor Drone\'s size, on the ground', () => {
    const { w } = world()
    const e = foe(w, 'scrapling', 20.5 * CELL, 15.5 * CELL)
    expect(e.rig.root.scale.x).toBe(SCRAPLING_SCALE)
    expect(e.def.fly).toBe(0)
    // The Scrapper's own bones: a magnet claw arm and a hammer arm.
    expect(e.rig.bones.elbowR).toBeDefined()
    expect(2.6 * SCRAPLING_SCALE).toBeLessThan(1.2)
    syncEnemyVisual(e, 1, 0)
  })

  it('hops down out of the boss, runs in and swings a blockable hammer', () => {
    const { w, hits } = world()
    const e = foe(w, 'scrapling', 20.5 * CELL, 16.5 * CELL)
    e.state = 'act'
    e.attack = 'hop'
    e.st = 0
    e.sx = e.x
    e.sz = e.z
    e.tx = e.x + 1.5
    e.tz = e.z
    e.hopY = 2
    e.y = 2
    run(w, e, SCRAPLING_HOP_T + 0.05)
    expect(e.y).toBe(0)
    expect(e.state).toBe('engage')
    run(w, e, 6)
    const d = Math.hypot(e.x - w.player.x, e.z - w.player.z)
    expect(d).toBeLessThan(SCRAPLING_REACH + 0.6)
    expect(hits.length).toBeGreaterThan(0)
    for (const h of hits) {
      expect(h.o.blockable).toBe(true)
      expect(h.o.kind).toBe('melee')
    }
  })

  it('a perfect block stuns it', () => {
    const { w } = world('parry')
    const e = foe(w, 'scrapling', 20.5 * CELL, 19.6 * CELL)
    run(w, e, 2.5)
    expect(e.state).toBe('stun')
  })

  it('two of them do not stand in each other', () => {
    const { w } = world()
    const a = foe(w, 'scrapling', 20.5 * CELL, 14.5 * CELL)
    const b = foe(w, 'scrapling', 20.5 * CELL + 0.1, 14.5 * CELL)
    for (let t = 0; t < 3; t += DT) { w.time += DT; updateEnemy(w, a, DT); updateEnemy(w, b, DT) }
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(a.def.radius)
  })
})

describe('both', () => {
  it('have their reach, names and plurals', () => {
    expect(ENEMY_REACH.shade?.slash).toBeGreaterThan(SHADE_REACH)
    expect(ENEMY_REACH.bulwark?.shot).toBe(Infinity)
    const L = en as unknown as { enemy: Record<string, string>; enemyPlural: Record<string, string> }
    for (const k of ['shade', 'bulwark']) {
      expect(L.enemy[k]).toBeTruthy()
      expect(L.enemyPlural[k]).toContain('|')
    }
  })
})
