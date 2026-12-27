// @vitest-environment jsdom
// A Stomper hit in mid-leap hung in the air for its whole stun (and thought
// and struck from up there after it): only a hand-kept list of kinds fell.
// Everything that walks now drops when a stun catches it in the air.
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/game/audio/sfx', () => ({ sfx: () => {} }))
vi.mock('@/use/useAds', () => ({ showMidgameAd: async () => {} }))
vi.mock('@/use/useAdGate', () => ({ canShowInterstitial: () => false, markInterstitialShown: () => {} }))
vi.mock('@/use/useCrazyGames', () => ({ triggerHappytime: () => {} }))
vi.mock('@/game/engine/app', () => ({ app: { setMode: () => {}, setWanted: () => {} } }))
vi.mock('@/game/fx/markers', async () => {
  const { Mesh, Group } = await import('three')
  return { makeBlobShadow: () => new Mesh(), makeTeleRing: () => new Group(), setTeleRing: () => {}, ShockRings: class {}, TargetArrow: class {} }
})
vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})

import { createEnemy, tryStun, updateEnemy } from '@/game/sim/enemies'
import { ENEMIES } from '@/game/data/enemies'
import { createNav } from '@/game/world/nav'
import { CELL, type MapData, type Room } from '@/game/world/levelGen'
import type { Enemy, EnemyKind, World } from '@/game/sim/world'

const DT = 1 / 60
const W = 40
const ROOM = { id: 0, x0: 2, z0: 2, w: 36, h: 36, depth: 0, parent: -1, children: [], role: 'fight', door: -1, cells: [] } as unknown as Room
const stubs = (): unknown => new Proxy({}, { get: () => () => {} })

const world = (): World => {
  const map = { w: W, h: W, cell: new Uint8Array(W * W).fill(1), pillars: [], room: new Int16Array(W * W), navBlock: new Uint8Array(W * W), rooms: [ROOM] } as unknown as MapData
  const noop = (): void => {}
  return {
    map, nav: createNav(map), time: 0,
    player: { x: 20 * CELL, z: 20 * CELL, y: 0, yaw: 0, pitch: 0 },
    combat: { iframes: 1e9 } as World['combat'],
    enemies: [] as Enemy[],
    fx: stubs(), markers: { spawn: noop, aim: noop, keep: noop }, shocks: stubs(),
    fireEnemyShot: noop, lobShell: noop, spawnWave: noop, spawnRing: noop, fireOrb: noop, pull: noop, slowPlayer: noop,
    spawnEnemy: noop, hitPlayer: () => 'hit', shake: noop, sfx: noop
  } as unknown as World
}

const foe = (w: World, kind: EnemyKind): Enemy => {
  const e = createEnemy(kind, 1, w.player.x, w.player.z + 6, 0)
  e.awake = true
  e.state = 'engage'
  e.cd = 0
  // A golem starts as a sleeping crate
  e.dormant = false
  if (e.golem) e.golem.unfold = 1
  w.enemies.push(e)
  return e
}

/** Step until it is down; the time that took. Never up, never awake up there. */
const down = (w: World, e: Enemy): number => {
  for (let k = 1; k < 120; k++) {
    const was = e.y
    w.time += DT
    updateEnemy(w, e, DT)
    expect(e.y).toBeLessThan(was)
    if (e.y > 0.25) expect(e.state).toBe('stun')
    if (e.y === 0) return k * DT
  }
  return Infinity
}

const WALKERS = (Object.keys(ENEMIES) as EnemyKind[]).filter(k => ENEMIES[k].fly === 0 && k !== 'miniboss' && k !== 'echo')

describe('stunned in the air', () => {
  it.each(WALKERS)('%s falls to its floor', kind => {
    for (const floor of [0, 6]) {
      const w = world()
      const e = foe(w, kind)
      e.floor = floor
      e.y = 4
      e.state = 'act'
      expect(tryStun(e, 0.15).dur).toBe(0.15)
      // 4 m takes about 0.6 s, longer than the stun: it is held till it lands
      const t = down(w, e)
      expect(t).toBeGreaterThan(0.4)
      expect(t).toBeLessThan(0.75)
      expect(e.state).toBe('stun')
      for (let k = 0; k < 30 && e.state === 'stun'; k++) updateEnemy(w, e, DT)
      expect(e.state).not.toBe('stun')
    }
  })

  it('a Stomper shot at the top of its leap comes down, hit again on the way or not', () => {
    for (const again of [false, true]) {
      const w = world()
      const e = foe(w, 'hopper')
      for (let k = 0; k < 600 && !(e.state === 'act' && e.y > 2); k++) {
        w.time += DT
        updateEnemy(w, e, DT)
      }
      expect(e.y).toBeGreaterThan(2)
      tryStun(e, 0.6)
      const top = e.y
      for (let k = 0; k < 10; k++) updateEnemy(w, e, DT)
      expect(e.y).toBeLessThan(top)
      if (again) tryStun(e, 0.6)
      expect(down(w, e)).toBeLessThan(0.6)
    }
  })

  it('a flyer only sags, and keeps flying', () => {
    const w = world()
    const e = foe(w, 'heli')
    e.y = ENEMIES.heli.fly
    tryStun(e, 1)
    for (let k = 0; k < 40; k++) updateEnemy(w, e, DT)
    expect(e.y).toBeCloseTo(0.45)
  })
})
