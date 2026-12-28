// @vitest-environment jsdom
// The Steel Hound's hunt (#253): from two thirds of its health it shuts Flux in
// a ring of fire, races round it and dashes through him along marked lanes. A
// step off the lane, a perfect block or the pillar between them answer it.

import { describe, expect, it, vi } from 'vitest'

vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})
import { generateStage } from '@/game/world/stages'
import { cellCenter, CELL } from '@/game/world/levelGen'
import { createNav, groundAt, hasLineOfSight } from '@/game/world/nav'
import { createMiniBoss, startMiniBoss, updateMiniBoss, syncMiniBoss } from '@/game/sim/miniBosses'
import { beginHound, HUNT_AIM, HUNT_AT, HUNT_DASHES, HUNT_R, HUNT_TELE, STEEL_HOUND, type HoundMem } from '@/game/sim/miniBoss/steelHound'
import { PLAYER_R } from '@/game/sim/constants'
import type { Enemy, World } from '@/game/sim/world'
import { mulberry32 } from '@/game/world/rng'

type Lane = { t: number; x0: number; z0: number; x1: number; z1: number; half: number; dur: number }

const arena = (seed: number, answer: 'hit' | 'parry' = 'hit') => {
  const map = generateStage('blaze', 1)
  const ch = map.challenge!
  const room = map.rooms[ch.room]!
  const box = [room.x0 * CELL, room.z0 * CELL, (room.x0 + room.w) * CELL, (room.z0 + room.h) * CELL] as const
  const post = map.pillars.find(p => p.x > box[0] && p.x < box[2] && p.z > box[1] && p.z < box[3])!
  const e = createMiniBoss(STEEL_HOUND, 8, cellCenter(ch.at[0]), cellCenter(ch.at[1]), room)
  // (Its room lies up on the climb)
  e.floor = groundAt(map, e.x, e.z)
  const hits: Array<{ t: number; kind: string; hazard?: string; x: number; z: number }> = []
  const lanes: Lane[] = []
  const stub = () => {}
  const w = {
    map, nav: createNav(map), time: 0, player: { x: e.x - 5, y: e.floor, z: e.z, yaw: 0, pitch: 0 }, combat: {}, enemies: [e],
    fx: { emit: stub, sparks: stub, orbBurst: stub, flash: stub, riseRing: stub },
    markers: { spawn: stub, lane: (x0: number, z0: number, x1: number, z1: number, half: number, dur: number) => lanes.push({ t: w.time, x0, z0, x1, z1, half, dur }), aim: stub, keep: stub, cancelIf: stub },
    shocks: { spawn: stub }, shake: stub, lobShell: stub, sfx: stub, fireEnemyShot: stub,
    hitPlayer: (_s: unknown, _d: number, h: { kind: string; hazard?: string }) => {
      hits.push({ t: w.time, kind: h.kind, hazard: h.hazard, x: w.player.x, z: w.player.z })
      if (h.kind === 'melee' && answer === 'parry') { e.state = 'stun'; e.st = 0; e.stunT = 2 }
      return h.kind === 'melee' ? answer : 'hit'
    }
  } as unknown as World
  const dice = vi.spyOn(Math, 'random').mockImplementation(mulberry32(seed))
  startMiniBoss(e)
  const m = e.challenge!.mem as HoundMem
  const run = (secs: number, on?: () => boolean, move?: () => void): void => {
    for (let k = 0; k < secs * 60; k++) {
      w.time += 1 / 60
      move?.()
      updateMiniBoss(w, e, 1 / 60)
      syncMiniBoss(e, 1, w.time)
      if (on?.()) return
    }
  }
  run(5, () => e.state === 'engage')
  return { w, e, m, room, box, post, hits, lanes, run, done: () => dice.mockRestore() }
}

describe('the Steel Hound\'s hunt', () => {
  it.each([1, 2])('comes only under two thirds of its health, at once, and again later (seed %d)', (seed) => {
    const a = arena(seed)
    const seen: string[] = []
    let was = ''
    const log = (): boolean => { if (a.e.state === 'tele' && was !== 'tele' && !(a.e.attack === 'hunt' && a.m.hunt.at === 'aim')) seen.push(a.e.attack); was = a.e.state; return false }
    const [cx, cz] = [a.w.player.x, a.w.player.z]
    const move = (): void => { a.w.player.x = cx + Math.sin(a.w.time) * 2; a.w.player.z = cz + Math.cos(a.w.time) * 2 }
    a.run(25, log, move)
    expect(seen).not.toContain('hunt')
    seen.length = 0
    a.e.hp = Math.floor(a.e.maxHp * HUNT_AT) - 1
    a.run(75, log, move)
    a.done()
    expect(seen.slice(0, 2)).toContain('hunt')
    expect(seen.filter(s => s === 'hunt').length).toBeGreaterThanOrEqual(2)
    expect(seen.filter(s => s === 'hunt').length).toBeLessThan(seen.length / 3)
  })

  it.each([1, 2, 3, 4])('dashes three times, each lane drawn for its whole wind-up and long enough to hold the dash; a step aside is enough (seed %d)', (seed) => {
    const a = arena(seed)
    const { e, m, w } = a
    beginHound(w, e, m, 'hunt', a.room)
    expect(e.teleDur).toBe(HUNT_TELE)
    expect(e.teleRed).toBe(true)
    let off = 0
    a.run(14, () => {
      if (e.state === 'act' && m.hunt.at === 'dash') {
        const l = a.lanes[a.lanes.length - 1]!
        const long = Math.hypot(l.x1 - l.x0, l.z1 - l.z0)
        const [ux, uz] = [(l.x1 - l.x0) / long, (l.z1 - l.z0) / long]
        off = Math.max(off, Math.abs((e.x - l.x0) * uz - (e.z - l.z0) * ux), (e.x - l.x0) * ux + (e.z - l.z0) * uz - long)
      }
      return e.state === 'recover'
    }, () => {
      // Off the lane, at a walk
      const l = a.lanes[a.lanes.length - 1]
      if (!l || w.time > l.t + l.dur || w.time < l.t + 0.3) return
      const long = Math.hypot(l.x1 - l.x0, l.z1 - l.z0)
      const [nx, nz] = [(l.z1 - l.z0) / long, -(l.x1 - l.x0) / long]
      const side = (w.player.x - l.x0) * nx + (w.player.z - l.z0) * nz
      const s = (side || 1) > 0 ? 1 : -1
      // (Toward the middle of the ring rather than into its flames)
      const [cx, cz] = [m.hunt.x - l.x0, m.hunt.z - l.z0]
      const mid = cx * nx + cz * nz
      const go = Math.abs(side) > 0.6 ? s : mid > 0 ? 1 : -1
      if (Math.abs(side) < 2.6) { w.player.x += nx * go * 4.7 / 60; w.player.z += nz * go * 4.7 / 60 }
    })
    a.done()
    expect(e.state).toBe('recover')
    expect(a.lanes.length).toBe(HUNT_DASHES[0])
    for (const l of a.lanes) expect(l.dur).toBeGreaterThan(HUNT_AIM)
    expect(off).toBeLessThan(0.6)
    expect(a.hits.filter(h => h.kind === 'melee').length).toBeLessThanOrEqual(1)
    expect(m.hunt.on).toBe(false)
  })

  it('hits who stands still, burns who runs out through the ring, and only there', () => {
    const a = arena(1)
    const { e, m, w } = a
    beginHound(w, e, m, 'hunt', a.room)
    a.run(14, () => e.state === 'recover')
    expect(a.hits.filter(h => h.kind === 'melee').length).toBeGreaterThanOrEqual(2)
    a.done()
    const b = arena(1)
    beginHound(b.w, b.e, b.m, 'hunt', b.room)
    const x0 = b.w.player.x
    // (Away from the hound; nothing burns before the howl is over)
    b.run(4, undefined, () => { if (b.w.player.x > x0 - 8) b.w.player.x -= 4.7 / 60 })
    const burnt = b.hits.filter(h => h.hazard === 'fire')
    for (const h of burnt) expect(Math.abs(Math.hypot(h.x - b.m.hunt.x, h.z - b.m.hunt.z) - HUNT_R)).toBeLessThan(3)
    b.done()
  })

  it('a perfect block ends it, and the pillar between them stuns it', () => {
    const a = arena(2, 'parry')
    beginHound(a.w, a.e, a.m, 'hunt', a.room)
    a.run(12, () => a.e.state === 'stun')
    expect(a.e.state).toBe('stun')
    a.run(0.1)
    expect(a.m.hunt.on).toBe(false)
    a.done()
    const b = arena(3)
    const { e, m, w, post } = b
    beginHound(w, e, m, 'hunt', b.room)
    let hid = false
    b.run(20, () => e.state === 'stun' || e.state === 'recover', () => {
      // Behind the pillar, from wherever it is
      const d = Math.hypot(post.x - e.x, post.z - e.z) || 1
      w.player.x = post.x + ((post.x - e.x) / d) * (1.2 + PLAYER_R)
      w.player.z = post.z + ((post.z - e.z) / d) * (1.2 + PLAYER_R)
      if (!hasLineOfSight(w.nav, e.x, e.z, w.player.x, w.player.z)) hid = true
    })
    b.done()
    expect(hid).toBe(true)
    expect(e.state).toBe('stun')
    expect(b.hits.filter(h => h.kind === 'melee').length).toBe(0)
  })
})
