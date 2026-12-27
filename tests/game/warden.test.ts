// @vitest-environment jsdom
// The Warden's three attacks and its crawlers (owner, 2026-12-24).
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { Vector3 } from 'three'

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

import {
  createEnemy, keepsHome, updateEnemy, syncEnemyVisual, MITES_MAX, MITE_LEAP_R, WARDEN_ALIVE, WARDEN_BROOD, WARDEN_MITES, WARDEN_OPEN, WARDEN_ROUNDS, WARDEN_SLAM_R, WARDEN_SLAM_TELE
} from '@/game/sim/enemies'
import { PLAYER_R } from '@/game/sim/constants'
import { createNav } from '@/game/world/nav'
import { CELL, type MapData, type Room } from '@/game/world/levelGen'
import { buildSculptedRig, parseSculpt } from '@/game/models/sculpted'
import { LEG, legWay } from '@/game/models/spiderLegs'
import { miteParts } from '@/game/models/enemies'
import { coplanarOverlaps } from './coplanar'
import type { Enemy, World } from '@/game/sim/world'

const DT = 1 / 60
const W = 30
const ROOM = { id: 0, x0: 2, z0: 2, w: 26, h: 26, depth: 0, parent: -1, children: [], role: 'fight', door: -1, cells: [] } as unknown as Room
const stubs = (): unknown => new Proxy({}, { get: () => () => {} })

const world = (answer: 'hit' | 'parry' = 'hit') => {
  const cell = new Uint8Array(W * W).fill(1)
  const map = { w: W, h: W, cell, pillars: [], room: new Int16Array(W * W), navBlock: new Uint8Array(W * W), rooms: [ROOM] } as unknown as MapData
  const hits: Array<{ who: string; kind: string; blockable: boolean }> = []
  const shots: Array<{ t: number; a: number }> = []
  const noop = (): void => {}
  const w = {
    map, nav: createNav(map), time: 0,
    player: { x: 15 * CELL, z: 15 * CELL, y: 0, yaw: 0, pitch: 0 },
    combat: { iframes: 0 } as World['combat'],
    enemies: [] as Enemy[],
    fx: stubs(), markers: { spawn: noop, lane: noop, aim: noop, keep: noop }, shocks: stubs(),
    fireEnemyShot: (_e: Enemy, _x: number, _y: number, _z: number, dx: number, _dy: number, dz: number) => { shots.push({ t: w.time, a: Math.atan2(dx, dz) }) },
    lobShell: noop, spawnWave: noop, spawnRing: noop, fireOrb: noop, pull: noop, slowPlayer: noop,
    addEnemy: (e: Enemy) => { w.enemies.push(e) },
    hitPlayer: (e: Enemy, _d: number, o: { kind: string; blockable: boolean }) => { hits.push({ who: e.kind, kind: o.kind, blockable: o.blockable }); return answer }, shake: noop, sfx: noop
  } as unknown as World
  const put = (kind: 'warden' | 'mite', away: number): Enemy => {
    const e = createEnemy(kind, 1, w.player.x, w.player.z - away, 0)
    Object.assign(e, { awake: true, state: 'engage', cd: 0, yaw: 0 })
    w.enemies.push(e)
    return e
  }
  const run = (s: number, each?: () => void | boolean): void => {
    for (let t = 0; t < s; t += DT) {
      w.time += DT
      for (const e of [...w.enemies]) if (e.state !== 'dead') updateEnemy(w, e, DT)
      if (each?.()) return
    }
  }
  return { w, hits, shots, put, run }
}

describe('the Warden', () => {
  it('sweeps three rounds across him, one after the other, then stands open', () => {
    const { shots, put, run } = world()
    const e = put('warden', 8)
    run(4, () => shots.length === WARDEN_ROUNDS)
    expect(shots).toHaveLength(WARDEN_ROUNDS)
    expect(shots[1]!.t - shots[0]!.t).toBeGreaterThan(0.1)
    // The middle one at him, the others to either side
    expect(Math.abs(shots[1]!.a)).toBeLessThan(0.02)
    expect(Math.sign(shots[0]!.a)).toBe(-Math.sign(shots[2]!.a))
    run(0.5)
    expect(e.guard).toBeLessThan(0.1)
    let open = 0
    run(4, () => { if (e.guard < 0.55) open += DT; return e.state === 'engage' })
    expect(open).toBeGreaterThan(WARDEN_OPEN - 0.7)
  })

  it('comes down on whoever stands under it, and he has the time to walk out', () => {
    const near = world()
    near.put('warden', 1.6)
    near.run(1.2)
    expect(near.hits).toEqual([{ who: 'warden', kind: 'aoe', blockable: false }])
    const out = world()
    out.put('warden', 1.6)
    out.run(1.2, () => { out.w.player.z += 4.7 * DT })
    expect(out.hits).toHaveLength(0)
    expect((WARDEN_SLAM_R + PLAYER_R - 1.2) / 4.7).toBeLessThan(WARDEN_SLAM_TELE)
  })

  it('lets crawlers out, never more than it may, over its sides onto the floor', () => {
    const { w, put, run } = world()
    const e = put('warden', 9)
    let most = 0
    run(16, () => {
      const up = w.enemies.filter(o => o.kind === 'mite' && o.state !== 'dead')
      most = Math.max(most, up.length)
      return e.attack === 'brood' && e.state === 'engage'
    })
    expect(most).toBe(WARDEN_BROOD)
    for (const o of e.brood!) {
      expect(o.y).toBe(0)
      expect(o.optional && o.rebuilt).toBe(true)
      // (it goes after him through any door, unlike the Store room's drones)
      expect(keepsHome(o)).toBe(false)
      expect(o.def.xp + o.def.bolts[1]).toBe(0)
    }
    // Shot down again and again: it runs out of them
    let all = 0
    run(90, () => {
      const up = w.enemies.filter(o => o.kind === 'mite' && o.state !== 'dead')
      all = Math.max(all, up.length)
      for (const o of up) if (o.state === 'engage') { o.state = 'dead'; o.hp = 0 }
    })
    expect(all).toBeLessThanOrEqual(WARDEN_ALIVE)
    expect(w.enemies.filter(o => o.kind === 'mite')).toHaveLength(WARDEN_MITES)
  })

  it('several of them do not flood the level', () => {
    const { w, put, run } = world()
    for (let k = 0; k < 5; k++) put('warden', 8 + k * 1.8)
    let most = 0
    run(25, () => { most = Math.max(most, w.enemies.filter(o => o.kind === 'mite' && o.state !== 'dead').length) })
    expect(most).toBeGreaterThan(2)
    expect(most).toBeLessThanOrEqual(MITES_MAX)
  })

  it('is posed through all of it without a broken number', () => {
    const { w, put, run } = world()
    put('warden', 7)
    run(14, () => {
      for (const o of w.enemies) {
        syncEnemyVisual(o, 0.5, w.time)
        for (const b of Object.values(o.rig.bones)) expect(Number.isFinite(b.quaternion.x + b.position.y)).toBe(true)
      }
    })
  })
})

describe('the sculpted Warden on its way', () => {
  it('walks on its points: a foot on the floor stays where it is', () => {
    const f = readFileSync(['figures', 'review/figures'].map(d => `src/assets/models/${d}/warden.bin`).find(existsSync)!)
    const { put, run } = world()
    const e = put('warden', 17)
    e.cd = 99
    e.rig = buildSculptedRig(parseSculpt(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer))
    const tip = new Vector3()
    const was: Vector3[] = Array.from({ length: 6 }, () => new Vector3())
    let slid = 0
    let way = 0
    let z = e.z
    let n = 0
    run(5, () => {
      syncEnemyVisual(e, 0.5, n++ * DT)
      e.rig.root.position.set(e.x, 0, e.z)
      e.rig.root.rotation.set(0, e.yaw, 0)
      e.rig.root.updateMatrixWorld(true)
      const on: boolean[] = []
      for (let k = 0; k < 6; k++) {
        const a = legWay(k)
        // (the shin's own frame lies along its leg)
        tip.set(0, -(LEG.body + LEG.hipY + LEG.kneeY), LEG.foot - LEG.knee)
        e.rig.bones[`shin${k}`]!.localToWorld(tip)
        on[k] = tip.y < 0.012 && was[k]!.y < 0.012
        expect(tip.y, `leg ${k}, ${a}`).toBeGreaterThan(-0.03)
        if (n > 40 && on[k]) slid += Math.hypot(tip.x - was[k]!.x, tip.z - was[k]!.z) / 3
        was[k]!.copy(tip)
      }
      if (n > 40) way += Math.abs(e.z - z)
      z = e.z
    })
    expect(way).toBeGreaterThan(1.5)
    expect(slid / way).toBeLessThan(0.05)
  })
})

describe('its crawler', () => {
  it('has no two parts in one plane (no z-fighting)', () => {
    const b = miteParts()
    b.build()
    expect(coplanarOverlaps(b.partGeometries)).toBe(0)
  })

  it('runs at him, gathers itself, leaps and bites; the bite can be blocked', () => {
    const { hits, put, run } = world()
    const e = put('mite', 7)
    let coil = 0
    run(8, () => {
      if (e.state === 'tele') coil += DT
      return hits.length > 0
    })
    expect(hits[0]).toEqual({ who: 'mite', kind: 'melee', blockable: true })
    expect(coil).toBeGreaterThan(0.4)
  })

  it('runs under a Warden that stands in its way', () => {
    const { w, hits, put, run } = world()
    const big = put('warden', 6)
    const e = put('mite', 7.2)
    big.cd = 99
    run(6, () => { w.player.x = 15 * CELL; return hits.length > 0 })
    expect(e.attack).toBe('bite')
    expect(hits.map(h => h.who)).toEqual(['mite'])
  })

  it('misses who steps aside at the flare', () => {
    const { w, hits, put, run } = world()
    const e = put('mite', MITE_LEAP_R - 0.3)
    run(2, () => {
      if (e.state === 'act') w.player.x += 6.5 * DT
      return e.state === 'recover'
    })
    expect(e.state).toBe('recover')
    expect(hits).toHaveLength(0)
  })

  it('lies on its back after a perfect block, and back on the floor', () => {
    const { put, run } = world('parry')
    const e = put('mite', 2)
    run(3, () => e.state === 'stun')
    expect(e.state).toBe('stun')
    run(0.5)
    expect(e.y).toBe(0)
  })
})
