// Vex's ship drops a machine (owner, 2026-12-21): the Blaze yard's Shade waits
// offstage until the Guardroid is down and Flux is in the yard, then rides a
// beam down to its post; the yard's way on waits for it too.
// @vitest-environment jsdom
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
import { Scene } from 'three'
import { generateMeltdown } from '@/game/world/stages/blaze'
import { spawnClimb } from '@/game/sim/climbSpawn'
import { VexDrop, DROP_CROSS, DROP_AT, DROP_FALL } from '@/game/sim/stages/vexDrop'
import { CELL } from '@/game/world/levelGen'
import { setBareTier } from '@/game/engine/bareTier'
import type { Enemy } from '@/game/sim/world'
import type { ClimbBody } from '@/game/sim/climb'

const DT = 1 / 60

describe('the Blaze yard\'s Shade, dropped by Vex\'s ship', async () => {
  const map = generateMeltdown(3)
  const t = map.terrain!
  const enemies: Enemy[] = await spawnClimb(map, { kinds: [['hardhat', 1]] } as never, 4)
  const shade = enemies.find(e => e.kind === 'shade')!
  const brute = enemies.find(e => e.kind === 'brute')!
  const sounds: string[] = []
  const host = {
    scene: new Scene(), map, enemies,
    fx: { riseRing: () => {}, sparks: () => {} },
    sfx: (n: string) => { sounds.push(n) }, shake: () => {}
  }
  const drop = new VexDrop(host as never, t)
  const body = (x: number, z: number): ClimbBody => ({ x, z, y: 21, vy: 0, grounded: true } as unknown as ClimbBody)
  const run = (p: ClimbBody, s: number) => { for (let n = 0; n < s / DT; n++) drop.update(DT, n * DT, p, true) }

  it('is held offstage from the build, in the yard', () => {
    expect(shade.room).toBe(3)
    expect(shade.offstage).toBe(true)
    expect(shade.awaitDrop).toBe(true)
    expect(shade.awake).toBe(false)
  })

  it('waits while the Guardroid stands, and while Flux is elsewhere', () => {
    run(body(shade.x + 3, shade.z), 3)
    expect(shade.offstage).toBe(true)
    brute.state = 'dead'
    run(body(map.start.x, map.start.z), 3)
    expect(shade.offstage).toBe(true)
    expect(sounds).not.toContain('beamIn')
  })

  it('the Guardroid down and Flux in the yard: the ship crosses, the beam brings it down awake', () => {
    const p = body(shade.x + 3, shade.z)
    expect(Math.floor(p.z / CELL) * map.w + Math.floor(p.x / CELL)).toBeGreaterThan(0)
    run(p, DROP_CROSS * DROP_AT + 0.1)
    expect(sounds).toContain('beamIn')
    expect(shade.offstage).toBe(false)
    expect(shade.y).toBeGreaterThan(2)
    run(p, DROP_FALL + 0.1)
    expect(shade.y).toBe(0)
    expect(shade.awake).toBe(true)
    expect(shade.awaitDrop).toBe(false)
  })

  it('comes too when the Guardroid falls as Flux stands in the shut doorway, in no room', () => {
    const d = map.doors.find(q => q.from === 3 && q.to === 4)!
    const e2 = { ...shade, offstage: true, awaitDrop: true, hold: true, y: 0, state: 'idle' } as Enemy
    const b2 = { ...brute, state: 'idle' } as Enemy
    const f = new VexDrop({ ...host, enemies: [e2, b2] } as never, t)
    const go = (p: ClimbBody, s: number) => { for (let n = 0; n < s / DT; n++) f.update(DT, n * DT, p, true) }
    // The passage's cell on the yard's side of the door
    const spot = [[0, 0], [0, -1], [0, 1], [1, 0], [-1, 0]].map(([di, dj]) => [d.i + di!, d.j + dj!] as const).find(([i, j]) => map.room[j * map.w + i] === -1 && map.cell[j * map.w + i] !== 0)!
    expect(spot, 'a cell of no room').toBeTruthy()
    const door = body((spot[0] + 0.5) * CELL, (spot[1] + 0.5) * CELL)
    go(body(shade.x + 3, shade.z), 0.5)
    go(door, 0.5)
    b2.state = 'dead'
    go(door, DROP_CROSS * DROP_AT + DROP_FALL + 0.2)
    expect(e2.offstage).toBe(false)
    expect(e2.awake).toBe(true)
    f.dispose()
  })

  it('on the weakest settings no ship crosses: the beam alone brings it', () => {
    setBareTier(true)
    try {
      const e2 = { ...shade, offstage: true, awaitDrop: true, hold: true, awake: false, y: 0, state: 'idle' } as Enemy
      const f = new VexDrop({ ...host, enemies: [e2] } as never, t)
      const ship = (f as unknown as { ship: { visible: boolean; children: unknown[] } }).ship
      expect(ship.children).toHaveLength(0)
      for (let n = 0; n < DROP_CROSS / DT; n++) {
        f.update(DT, n * DT, body(shade.x + 3, shade.z), true)
        expect(ship.visible).toBe(false)
      }
      expect([e2.offstage, e2.awake, e2.y]).toEqual([false, true, 0])
      f.dispose()
    } finally { setBareTier(false) }
  })

  it('a resume after the drop puts it straight on its post', () => {
    expect(drop.save()).toBe(1)
    const e2 = { ...shade, offstage: true, awaitDrop: true, hold: true, y: 0, state: 'idle' } as Enemy
    const d2 = new VexDrop({ ...host, enemies: [e2] } as never, t)
    d2.restore(1)
    expect(e2.offstage).toBe(false)
    expect(e2.awaitDrop).toBe(false)
  })
})
