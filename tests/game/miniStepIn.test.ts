// @vitest-environment jsdom
// A challenge mini-boss comes a step nearer as it winds up against an expert, and
// only where its mark goes with it: a lane or a ring laid from where it stood stays true.
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/game/audio/sfx', () => ({ sfx: () => {} }))
vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})

import { Foresight } from '@/game/sim/foresight'
import { createMiniBoss, startMiniBoss, updateMiniBoss, STEPS_IN } from '@/game/sim/miniBosses'
import { MINI_BOSSES } from '@/game/sim/miniBoss/registry'
import { FloorMarkers } from '@/game/fx/markers'
import { createNav } from '@/game/world/nav'
import { CELL, type MapData, type Room } from '@/game/world/levelGen'
import { Scene } from 'three'
import type { World } from '@/game/sim/world'

const DT = 1 / 60
const N = 24
const ROOM = { id: 0, x0: 2, z0: 2, w: 20, h: 20, depth: 0, parent: -1, children: [], role: 'fight', door: -1, cells: [] } as unknown as Room
const stubs = (): unknown => new Proxy({}, { get: () => () => {} })

const fight = (id: string, score: number, seconds: number): Record<string, number[]> => {
  const map = { w: N, h: N, cell: new Uint8Array(N * N).fill(1), pillars: [], room: new Int16Array(N * N), navBlock: new Uint8Array(N * N), rooms: [ROOM] } as unknown as MapData
  const noop = (): void => {}
  const player = { x: 12 * CELL, z: 12 * CELL, y: 0, yaw: 0, pitch: 0, vx: 0, vz: 0 }
  const w = {
    scene: new Scene(), map, nav: createNav(map), time: 0, player, combat: { hp: 100, maxHp: 100, dead: false, slideT: 0, iframes: 0 }, enemies: [],
    fx: stubs(), markers: new FloorMarkers(), shocks: stubs(), fireEnemyShot: noop, lobShell: noop, spawnWave: noop, spawnRing: noop, fireOrb: noop, pull: noop,
    slowPlayer: noop, spawnEnemy: noop, hitPlayer: () => 'miss', shake: noop, sfx: noop, foresight: new Foresight([score, score, score, score])
  } as unknown as World & { foresight: Foresight }
  const e = createMiniBoss(Object.values(MINI_BOSSES).find(s => s.id === id)!, 6, player.x, player.z - 9, ROOM)
  w.scene!.add(e.root)
  w.enemies.push(e)
  startMiniBoss(e)
  const moved: Record<string, number[]> = {}
  let from: [number, number, string] | null = null
  for (let t = 0; t < seconds; t += DT) {
    w.time += DT
    // (Never quite still: a dive lands beside him)
    player.x = 12 * CELL + Math.sin(t * 0.7) * 1.5
    player.z = 12 * CELL + Math.cos(t * 0.5) * 1.5
    w.foresight.step({ time: w.time, player: w.player, combat: w.combat, enemies: [e] }, DT, true)
    for (const k of ['defence', 'health'] as const) w.foresight.meter.parts[k] = score / 100
    updateMiniBoss(w, e, DT)
    if (e.state === 'tele' && !from) from = [e.x, e.z, e.attack]
    else if (e.state !== 'tele' && from) from = null
    // (Body to body he and it push each other apart: that is no step)
    if (Math.hypot(e.x - player.x, e.z - player.z) < e.def.radius + 1) from = null
    if (from && e.st > e.teleDur * 0.9) { (moved[from[2]] ??= []).push(Math.hypot(e.x - from[0], e.z - from[1])); from[0] = e.x; from[1] = e.z }
  }
  return moved
}

afterEach(() => { vi.restoreAllMocks() })

describe('a mini-boss winding up', () => {
  it.each(['steelHound', 'lodestoneGolem', 'sentinelPrototype', 'stormHornetQueen', 'pufferMatriarch'])('%s: nearer to an expert, where its mark goes along', (id) => {
    // (Which attack comes, and from how far, is dice: the same every time here)
    let seed = +(process.env.STEP_SEED ?? 7)
    vi.spyOn(Math, 'random').mockImplementation(() => ((seed = (seed * 16807) % 2147483647) / 2147483647))
    const [expert, good] = [fight(id, 95, 50), fight(id, 75, 50)]
    const all = Object.entries(expert)
    expect(all.length).toBeGreaterThan(1)
    let most = 0
    for (const [a, l] of all) {
      const top = Math.max(...l)
      if (STEPS_IN.has(a)) most = Math.max(most, top)
      else expect(top, a).toBeLessThan(0.05)
    }
    expect(most).toBeGreaterThan(0.2)
    for (const [a, l] of Object.entries(good)) expect(Math.max(...l), a).toBeLessThan(0.05)
  })
})
