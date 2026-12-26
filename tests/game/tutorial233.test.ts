// @vitest-environment jsdom
// Roadmap #233 (owner, 2026-12-23): in the tutorial the Wheel hall's Roller and
// Shield Trooper keep their corners instead of stacking up in the doorway, the
// Shade waits well inside the Crossing hall, and after more than two weapon
// waves in a row shot down with the buster Flux walks to the lesson board. And
// the lighter Vex ship for weak devices in the first rooms.
import { afterEach, describe, expect, it, vi } from 'vitest'
vi.mock('@/game/fx/markers', async () => {
  const { Mesh, Group } = await import('three')
  return { makeBlobShadow: () => new Mesh(), makeTeleRing: () => new Group(), setTeleRing: () => {} }
})
vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), levelAtlas: () => new Texture(), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})
import { Mesh, type BufferGeometry } from 'three'
import { generateWakeUpCall } from '@/game/world/stages/tutorial'
import { createNav, hasLineOfSight, isSolidAt } from '@/game/world/nav'
import { doorwayOf, planWalkthrough } from '@/game/sim/walkthrough'
import { spawnTutorial } from '@/game/sim/spawn'
import { updateEnemy, wake } from '@/game/sim/enemies'
import { DoorTease, planTease, teasesFrom } from '@/game/sim/roomPayoff'
import { WALK_SPEED } from '@/game/sim/constants'
import { BOARD_LOOK, BoardShow, boardDistance } from '@/game/sim/boardShow'
import { SCREEN_H, SCREEN_W, BEZEL_PAD } from '@/game/fx/blockScreen'
import { SHIP_LITE_TRIS, buildVexShip, vexShipParts } from '@/game/sim/tutorialOpening'
import { setDeviceTier } from '@/game/engine/sceneTier'
import { coplanarOverlaps } from './coplanar'
import type { Enemy, World } from '@/game/sim/world'

const map = generateWakeUpCall(1)
const nav = createNav(map)
const plan = planWalkthrough(map)
const cast = await spawnTutorial(map, nav, plan, 1)
const inRoom = (room: number, kind: string): Enemy => cast.find(e => e.room === room && e.kind === kind)!
const world = (x: number, z: number, enemies: Enemy[]): World => ({
  map, nav, time: 0, player: { x, z, y: 0, yaw: 0, pitch: 0 }, enemies,
  sfx: () => {}, fireEnemyShot: () => {}, lobShell: () => {}, hitPlayer: () => '', telegraph: () => {},
  fx: { emit: () => {}, sparks: () => {}, riseRing: () => {} }, shocks: { spawn: () => {} }, shake: () => {}
}) as unknown as World

describe('the Wheel hall', () => {
  it('its two stand at open, separate spots in plain view of the doorway, off its line', () => {
    const r = inRoom(8, 'roller')
    const t = inRoom(8, 'trooper')
    const [dx, dz] = doorwayOf(map, 8)
    for (const e of [r, t]) {
      expect(isSolidAt(nav, e.x, e.z)).toBe(false)
      expect(hasLineOfSight(nav, dx, dz, e.x, e.z)).toBe(true)
      expect(Math.hypot(e.x - dx, e.z - dz)).toBeGreaterThan(7)
      expect(Math.abs(e.z - dz)).toBeGreaterThan(4)
    }
    expect(Math.hypot(r.x - t.x, r.z - t.z)).toBeGreaterThan(8)
  })

  it('awake, with Flux backed out of the hall, they keep clear of the doorway (they stacked up in it)', () => {
    const r = inRoom(8, 'roller')
    const t = inRoom(8, 'trooper')
    const [dx, dz] = doorwayOf(map, 8)
    // Flux in the Drone room, straight through the open door.
    const w = world(dx + 5 * 3, dz, [r, t])
    wake(w, r)
    for (let n = 0; n < 60 * 15; n++) {
      ;(w as { time: number }).time += 1 / 60
      for (const e of [r, t]) {
        updateEnemy(w, e, 1 / 60)
        expect(Math.hypot(e.x - dx, e.z - dz)).toBeGreaterThan(5)
      }
    }
    expect(r.awake && t.awake).toBe(true)
  })
})

describe('the Crossing hall’s Shade', () => {
  it('waits well inside the hall, in sight of the doorway', () => {
    const s = inRoom(4, 'shade')
    const [dx, dz] = doorwayOf(map, 4)
    expect(isSolidAt(nav, s.x, s.z)).toBe(false)
    expect(Math.hypot(s.x - dx, s.z - dz)).toBeGreaterThan(11)
    expect(hasLineOfSight(nav, dx, dz, s.x, s.z)).toBe(true)
  })
})

// Owner, 2026-12-23: the peek only in rooms 1 to 4, and nobody left in a doorway.
// (Room 2, the round hall: nobody peeks, its Hardhat waits out the duel, #236.)
describe('the peek through the door', () => {
  const doorOf = (room: number) => map.doors[plan.gates.find(g => g.room === room)!.door]!

  it('is for rooms 1 to 4 only', () => {
    expect(plan.path.map((_, at) => at).filter(teasesFrom)).toEqual([1, 2, 3, 4])
  })

  for (const [room, kind] of [[3, 'trooper']] as const) {
    it(`room ${room}: its ${kind} peeks, and is back at its place before Flux, walking straight on, is through the door`, async () => {
      const es = await spawnTutorial(map, nav, plan, 1)
      const d = doorOf(room - 1)
      const t = planTease(nav, map, es, d, room)
      if (t.kind !== 'peek') throw new Error('no peek')
      expect(t.e.kind).toBe(kind)
      const w = world(t.spot[0] - 18, t.spot[1], es)
      const tease = new DoorTease(t)
      const run = (until: () => boolean, walk = 0): void => {
        for (let n = 0; n < 60 * 12 && !until(); n++) {
          w.player.x += walk / 60
          updateEnemy(w, t.e, 1 / 60)
          tease.update(w.player.x, w.player.z, w.player.x > (d.i + 1) * 3 ? room : room - 1)
        }
      }
      run(() => tease.phase === 'wait')
      expect(tease.phase).toBe('wait')
      run(() => w.player.x > (d.i + 1) * 3, WALK_SPEED)
      expect(Math.hypot(t.e.x - t.home[0], t.e.z - t.home[1])).toBeLessThan(0.3)
    })
  }

  it('never the Shade: he waits in the Crossing hall', () => {
    expect(planTease(nav, map, cast, doorOf(3), 4).kind).toBe('heard')
  })

  it('the block lesson’s Trooper, hit while it peeks, still goes back to its spot', async () => {
    const es = await spawnTutorial(map, nav, plan, 1)
    const t = planTease(nav, map, es, doorOf(2), 3)
    if (t.kind !== 'peek') throw new Error('no peek')
    t.e.rooted = true
    const w = world(t.spot[0] - 18, t.spot[1], es)
    const tease = new DoorTease(t)
    for (let n = 0; n < 60 * 8 && tease.phase !== 'wait'; n++) { updateEnemy(w, t.e, 1 / 60); tease.update(w.player.x, w.player.z, 2) }
    wake(w, t.e)
    tease.update(w.player.x, w.player.z, 2)
    for (let n = 0; n < 60 * 8; n++) updateEnemy(w, t.e, 1 / 60)
    expect(Math.hypot(t.e.x - t.home[0], t.e.z - t.home[1])).toBeLessThan(0.3)
  })
})

describe('the walk to the lesson board', () => {
  it('goes to the spot, looks for its two seconds only once there and turned, then turns back to the room', () => {
    const s = new BoardShow([[0, -3], [3, -3]])
    let x = 0
    let z = 0
    let look = 0
    for (let n = 0; n < 60 * 20 && s.phase !== 'done'; n++) {
      const was = s.phase
      const go = s.step(1 / 60, x, z, 0)
      if (go) { x += go[0] * 4.7 / 60; z += go[1] * 4.7 / 60 }
      if (was === 'look') { look += 1 / 60; expect(go).toBeNull() }
    }
    expect(s.phase).toBe('done')
    expect(Math.hypot(x - 3, z + 3)).toBeLessThan(0.2)
    expect(look).toBeCloseTo(BOARD_LOOK, 1)
  })

  it('a way he cannot walk ends the walk by itself: he looks from where he stands', () => {
    const s = new BoardShow([[50, 0]])
    let t = 0
    for (; t < 20 && s.phase !== 'done'; t += 1 / 60) s.step(1 / 60, 0, 0, 1)
    expect(s.phase).toBe('done')
    expect(t).toBeLessThan(10)
  })

  it('the whole board fits the view, on a desktop and on a phone held upright', () => {
    for (const aspect of [16 / 9, 4 / 3, 9 / 16, 9 / 19.5]) {
      const w = SCREEN_W / 2 + BEZEL_PAD
      const h = SCREEN_H / 2 + BEZEL_PAD
      const d = boardDistance(w, h, 70, aspect)
      const ty = Math.tan((70 * Math.PI) / 360)
      expect(w / (d * ty * aspect)).toBeLessThan(0.95)
      expect(h / (d * ty)).toBeLessThan(0.6)
      // …and he stands inside the room.
      const s = map.lessonScreens!.find(k => k.kind === 'weapon')!
      expect(isSolidAt(nav, s.x + Math.sin(s.yaw) * d, s.z + Math.cos(s.yaw) * d)).toBe(false)
    }
  })
})

describe('the weak device’s Vex ship', () => {
  afterEach(() => setDeviceTier(null))
  const drawn = (lite: boolean): number => {
    let n = 0
    buildVexShip(lite).traverse(o => {
      const g = (o as Mesh).geometry as BufferGeometry | undefined
      if (g) n += (g.index ? g.index.count : g.attributes.position!.count) / 3
    })
    return n
  }
  const box = (lite: boolean): number[] => {
    const lo = [1e9, 1e9, 1e9]
    const hi = [-1e9, -1e9, -1e9]
    const p = vexShipParts(lite)
    for (const g of [...p.toon, ...p.glow]) {
      g.computeBoundingBox()
      g.boundingBox!.min.toArray().forEach((v, i) => { lo[i] = Math.min(lo[i]!, v) })
      g.boundingBox!.max.toArray().forEach((v, i) => { hi[i] = Math.max(hi[i]!, v) })
    }
    return [...lo, ...hi]
  }

  it(`draws at most ${SHIP_LITE_TRIS} triangles, its outline included, under a third of the full one`, () => {
    expect(drawn(true)).toBeLessThanOrEqual(SHIP_LITE_TRIS)
    expect(drawn(false)).toBeGreaterThan(drawn(true) * 2.5)
  })

  it('keeps the silhouette: the same reach on every side, within half a metre', () => {
    const a = box(true)
    box(false).forEach((v, i) => expect(Math.abs(v - a[i]!), `side ${i}`).toBeLessThan(0.5))
  })

  it('has no two coplanar faces', () => {
    const p = vexShipParts(true)
    expect(coplanarOverlaps([...p.toon, ...p.glow])).toBe(0)
  })

  it('is the one a weak device gets; the others keep the full ship', () => {
    const full = vexShipParts(false).toon.length
    setDeviceTier('weak')
    expect(vexShipParts().toon.length).toBeLessThan(full)
    setDeviceTier('medium')
    expect(vexShipParts().toon.length).toBe(full)
  })
})
