// @vitest-environment jsdom
// Dr. Vex's own effects (#3d-vex-7): his shots leave the gun that throws them
// and still go for Flux, the sweep shows on the floor what it bites before it
// bites, and his waves run where they hit.
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/game/audio/sfx', () => ({ sfx: () => {} }))
vi.mock('@/game/fx/markers', async (orig) => {
  const { Mesh, Group } = await import('three')
  return { ...(await orig<object>()), makeBlobShadow: () => new Mesh(), makeTeleRing: () => new Group(), setTeleRing: () => {} }
})

import { Scene, Vector3 } from 'three'
import { createBoss, startBossAttack, syncBossVisual, updateBoss } from '@/game/sim/bosses'
import { vexGun } from '@/game/sim/vexGuns'
import { VEX_REACH, VexWave, sweepHalf } from '@/game/fx/vexWave'
import { VoltWave } from '@/game/fx/voltWave'
import { buildShotProp } from '@/game/fx/weaponShots'
import { BOSSES } from '@/game/data/bosses'
import { EYE_H } from '@/game/sim/constants'
import { createNav } from '@/game/world/nav'
import type { Mesh } from 'three'
import type { MapData } from '@/game/world/levelGen'
import type { World } from '@/game/sim/world'

const DT = 1 / 60
const noop = (): void => {}
type Shot = { bone: string; at: Vector3; dir: Vector3 }

const run = (attack: string, secs: number, at: [number, number] = [60, 68], each?: (s: ReturnType<typeof setup>) => void) => {
  const s = setup(at)
  startBossAttack(s.w, s.e, attack)
  for (let i = 0; i < secs / DT; i++) {
    s.w.time += DT
    s.e.cd = 99
    updateBoss(s.w, s.e, DT, null)
    s.wave.update(DT, s.w.fx)
    s.w.volt!.update(DT, s.w.fx)
    syncBossVisual(s.e, 1)
    each?.(s)
  }
  return s
}
const setup = ([px, pz]: [number, number]) => {
  const map = { w: 40, h: 40, cell: new Uint8Array(1600).fill(1), pillars: [], room: new Int16Array(1600), rooms: [], navBlock: new Uint8Array(1600) } as unknown as MapData
  const e = createBoss('vexMk1', 3, 60, 60, 0)
  const shots: Shot[] = []
  const hits: number[] = []
  const wave = new VexWave()
  /** Which of his guns a shot starts at. */
  const gunAt = (x: number, y: number, z: number): string => ['muzzleL', 'muzzleR', 'orb'].find(b => vexGun(e, b)!.distanceTo(new Vector3(x, y, z)) < 0.4) ?? 'none'
  const shot = (x: number, y: number, z: number, dx: number, dy: number, dz: number): void => {
    shots.push({ bone: gunAt(x, y, z), at: new Vector3(x, y, z), dir: new Vector3(dx, dy, dz).normalize() })
  }
  const w = {
    scene: new Scene(), map, nav: createNav(map), time: 0, player: { x: px, z: pz, yaw: Math.PI, pitch: 0, y: 0 },
    combat: { iframes: 0, charging: false, charge: 0, hp: 100, maxHp: 100 }, enemies: [e], stats: { chargeTimeMul: 1 }, hitStop: 0,
    fx: { sparks: noop, emit: noop, orbBurst: noop, flash: noop, riseRing: noop }, markers: { spawn: noop, lane: noop, aim: noop, keep: noop, release: noop }, shocks: { spawn: noop, spawnLinear: noop },
    shake: noop, sfx: noop, hitPlayer: () => { hits.push(e.st); return 'hit' }, spawnRing: vi.fn(), lobShell: noop, spawnWave: noop,
    fireEnemyShot: (_e: unknown, x: number, y: number, z: number, dx: number, dy: number, dz: number) => shot(x, y, z, dx, dy, dz),
    fireOrb: (_e: unknown, x: number, y: number, z: number) => shot(x, y, z, px - x, EYE_H - 0.45 - y, pz - z),
    fireMissile: (_e: unknown, x: number, y: number, z: number, dx: number, dz: number) => shot(x, y, z, dx, 0, dz),
    volt: new VoltWave(), vexWave: wave
  } as unknown as World
  e.state = 'engage'
  e.awake = true
  e.y = e.py = BOSSES.vexMk1.fly
  syncBossVisual(e, 1)
  return { w, e, shots, hits, wave }
}

describe('his guns', () => {
  it.each([['flameBurst', 'muzzleL'], ['iceVolley', 'muzzleR'], ['orbStorm', 'orb']])('%s leaves its own gun', (attack, bone) => {
    const { shots } = run(attack, 2.2)
    expect(shots.length).toBeGreaterThan(2)
    for (const s of shots) expect(s.bone).toBe(bone)
  })

  it('the middle flame and every icicle pass through Flux\'s chest, near and far', () => {
    for (const at of [[60, 63.2], [60, 68], [53, 66]] as Array<[number, number]>) {
      for (const [attack, mid] of [['flameBurst', [2]], ['iceVolley', [0, 1, 2]]] as Array<[string, number[]]>) {
        const { shots } = run(attack, 2.2, at)
        for (const k of mid) {
          const { at: from, dir } = shots[k]!
          const to = new Vector3(at[0], EYE_H - 0.45, at[1])
          const along = to.clone().sub(from).dot(dir)
          expect(from.clone().addScaledVector(dir, along).distanceTo(to), `${attack} ${k} at ${at}`).toBeLessThan(0.15)
        }
      }
    }
  })

  it('a rocket leaves the claw on the side it is flung to', () => {
    const { shots } = run('homingSalvo', 2.5)
    expect(shots).toHaveLength(BOSSES.vexMk1.homing.n)
    expect(new Set(shots.map(s => s.bone))).toEqual(new Set(['muzzleL', 'muzzleR']))
    for (const s of shots) expect(Math.sign(s.dir.x)).toBe(Math.sign(s.at.x - 60))
  })

  it('shells and rockets stay cheap', () => {
    for (const id of ['vexShell', 'vexRocket'] as const) {
      let n = 0
      buildShotProp(id).root.traverse(o => { const g = (o as Mesh).geometry; if (g) n += (g.index?.count ?? g.attributes.position!.count) / 3 })
      expect(n, id).toBeLessThan(4500)
    }
  })
})

describe('the core sweep', () => {
  it('marks the floor before the beam is on, and bites only under the beam', () => {
    const seen: string[] = []
    // (Off to the side: the beam has to come round to him)
    const { hits } = run('coreSweep', 6, [60, 68], (s) => {
      const { mark, beam } = s.wave.sweeping
      const k = `${mark ? 'mark' : '-'} ${beam ? 'beam' : '-'}`
      if (seen.at(-1) !== k) seen.push(k)
      if (s.hits.length === 1 && s.hits[0] !== -1) {
        expect(beam).toBe(true)
        s.hits[0] = -1
      }
    })
    expect(seen).toEqual(['- -', 'mark -', 'mark beam', '- -'])
    expect(hits).toEqual([-1])
  })

  it('its mark is as wide as its bite', () => {
    expect(sweepHalf(1)).toBeCloseTo(0.5)
    expect(sweepHalf(8)).toBeCloseTo(0.2)
  })
})

describe('his waves', () => {
  it('the blast runs its whole ring; the dive throws one; the volt ring brings bolts down off both antennas', () => {
    expect(VEX_REACH).toBeGreaterThan(12)
    let far = 0
    run('chargedBlast', 6, [60, 78], s => { far = Math.max(far, s.wave.front) })
    expect(far).toBeGreaterThan(BOSSES.vexMk1.blast.r)
    let dived = -1
    run('dive', 3, [60, 66], s => { dived = Math.max(dived, s.wave.front) })
    expect(dived).toBeGreaterThan(2)
    let bolts = 0
    run('voltRing', 2.4, [60, 68], s => { bolts = Math.max(bolts, s.w.volt!.striking) })
    expect(bolts).toBeGreaterThanOrEqual(2)
  })
})
