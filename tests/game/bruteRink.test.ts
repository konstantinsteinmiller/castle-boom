// @vitest-environment jsdom
// The Icebreaker Brute's two newer moves (#253): the Ice Golem's frost breath
// up close and, from two thirds of its health, black ice over the whole room:
// Flux slides, it skates through him along marked lanes and runs into the wall.

import { describe, expect, it, vi } from 'vitest'

vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})
import { generateStage } from '@/game/world/stages'
import { cellCenter, CELL } from '@/game/world/levelGen'
import { createNav, groundAt } from '@/game/world/nav'
import { createMiniBoss, startMiniBoss, updateMiniBoss, syncMiniBoss } from '@/game/sim/miniBosses'
import { beginBrute, FROST_RANGE, ICEBREAKER_BRUTE, RINK_AIM, RINK_AT, RINK_RUNS, RINK_TELE, type BruteMem } from '@/game/sim/miniBoss/icebreakerBrute'
import { PLAYER_R } from '@/game/sim/constants'
import type { Enemy, World } from '@/game/sim/world'
import { mulberry32 } from '@/game/world/rng'

type Lane = { t: number; x0: number; z0: number; x1: number; z1: number; dur: number }

const arena = (seed: number, answer: 'hit' | 'parry' = 'hit') => {
  const map = generateStage('cryo', 1)
  const ch = map.challenge!
  const room = map.rooms[ch.room]!
  const box = [room.x0 * CELL, room.z0 * CELL, (room.x0 + room.w) * CELL, (room.z0 + room.h) * CELL] as const
  const post = map.pillars.find(p => p.x > box[0] && p.x < box[2] && p.z > box[1] && p.z < box[3])!
  const e = createMiniBoss(ICEBREAKER_BRUTE, 8, cellCenter(ch.at[0]), cellCenter(ch.at[1]), room)
  e.floor = groundAt(map, e.x, e.z)
  const hits: Array<{ t: number; attack: string; kind: string; d: number }> = []
  const lanes: Lane[] = []
  let iced = 0
  const stub = () => {}
  const w = {
    map, nav: createNav(map), time: 0, player: { x: e.x, y: e.floor, z: e.z + 5, yaw: 0, pitch: 0 }, combat: {}, enemies: [e],
    fx: { emit: stub, sparks: stub, orbBurst: stub, flash: stub, riseRing: stub },
    markers: { spawn: stub, release: stub, lane: (x0: number, z0: number, x1: number, z1: number, _h: number, dur: number) => lanes.push({ t: w.time, x0, z0, x1, z1, dur }), aim: stub, keep: stub, cancelIf: stub },
    shocks: { spawn: stub }, shake: stub, lobShell: stub, sfx: stub, slowPlayer: stub,
    icePlayer: () => { iced = w.time },
    hitPlayer: (_s: unknown, _d: number, h: { kind: string }) => {
      hits.push({ t: w.time, attack: e.attack, kind: h.kind, d: Math.hypot(w.player.x - e.x, w.player.z - e.z) })
      if (h.kind === 'melee' && answer === 'parry') { e.state = 'stun'; e.st = 0; e.stunT = 2 }
      return h.kind === 'melee' ? answer : 'hit'
    }
  } as unknown as World
  const dice = vi.spyOn(Math, 'random').mockImplementation(mulberry32(seed))
  startMiniBoss(e)
  const m = e.challenge!.mem as BruteMem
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
  return { w, e, m, room, box, post, hits, lanes, run, iced: () => iced, done: () => dice.mockRestore() }
}

/** The way of a lane off `l`, to the side with more room. */
const aside = (a: ReturnType<typeof arena>, l: Lane, v: number): void => {
  const p = a.w.player
  const long = Math.hypot(l.x1 - l.x0, l.z1 - l.z0)
  const [nx, nz] = [(l.z1 - l.z0) / long, -(l.x1 - l.x0) / long]
  const off = (p.x - l.x0) * nx + (p.z - l.z0) * nz
  const mid = ((a.box[0] + a.box[2]) / 2 - l.x0) * nx + ((a.box[1] + a.box[3]) / 2 - l.z0) * nz
  const s = Math.abs(off) > 0.7 ? Math.sign(off) : Math.sign(mid - off) || 1
  if (Math.abs(off) > 2.8) return
  p.x = Math.min(a.box[2] - PLAYER_R, Math.max(a.box[0] + PLAYER_R, p.x + nx * s * v / 60))
  p.z = Math.min(a.box[3] - PLAYER_R, Math.max(a.box[1] + PLAYER_R, p.z + nz * s * v / 60))
}

describe('the Icebreaker Brute\'s black ice', () => {
  it.each([1, 2, 3])('five different moves: the breath up close from the start, the ice under two thirds of its health (seed %d)', (seed) => {
    const a = arena(seed)
    const seen: string[] = []
    let was = ''
    const log = (): boolean => { if (a.e.state === 'tele' && was !== 'tele' && !(a.e.attack === 'rink' && a.m.rink.at === 'aim')) seen.push(a.e.attack); was = a.e.state; return false }
    const [cx, cz] = [(a.box[0] + a.box[2]) / 2, (a.box[1] + a.box[3]) / 2]
    const move = (): void => { a.w.player.x = cx + Math.sin(a.w.time * 0.6) * 4; a.w.player.z = cz + Math.cos(a.w.time * 0.6) * 4 }
    a.run(45, log, move)
    expect(seen).not.toContain('rink')
    expect(seen).toContain('breath')
    const before = seen.splice(0)
    a.e.hp = Math.floor(a.e.maxHp * RINK_AT) - 1
    a.run(80, log, move)
    a.done()
    expect(seen.slice(0, 2)).toContain('rink')
    expect(new Set([...before, ...seen]).size).toBe(5)
    expect(seen.filter(s => s === 'rink').length).toBeLessThan(seen.length / 3)
    for (const h of a.hits) if (h.attack === 'breath') expect(h.d).toBeLessThanOrEqual(FROST_RANGE + PLAYER_R + 0.01)
  })

  it.each([1, 2, 3])('freezes the room, skates three marked lanes to the wall and stands dazed at each; a step aside, even on ice, is enough (seed %d)', (seed) => {
    const a = arena(seed)
    const { e, m, w } = a
    beginBrute(w, e, m, 'rink', a.room)
    expect(e.teleDur).toBe(RINK_TELE)
    let off = 0
    let dazed = 0
    a.run(25, () => {
      if (e.state === 'act' && m.rink.at === 'skate') {
        expect(a.iced()).toBeGreaterThan(w.time - 0.1)
        const l = a.lanes[a.lanes.length - 1]!
        const long = Math.hypot(l.x1 - l.x0, l.z1 - l.z0)
        const [ux, uz] = [(l.x1 - l.x0) / long, (l.z1 - l.z0) / long]
        off = Math.max(off, Math.abs((e.x - l.x0) * uz - (e.z - l.z0) * ux), (e.x - l.x0) * ux + (e.z - l.z0) * uz - long)
      }
      if (e.state === 'recover' && m.rink.at === 'daze') dazed++
      return e.state === 'engage' || e.state === 'stun'
    }, () => {
      const l = a.lanes[a.lanes.length - 1]
      // (Half the walk's speed: it takes him a while to get going on ice)
      if (l && w.time < l.t + l.dur && w.time > l.t + 0.3) aside(a, l, 3)
    })
    a.done()
    // (Its lane may lead into the pillar: then it is stunned, and the ice gone)
    if (e.state !== 'stun') {
      expect(a.lanes.length).toBe(RINK_RUNS[0])
      expect(dazed / 60).toBeGreaterThan(3.5)
    }
    for (const l of a.lanes) expect(l.dur).toBeGreaterThan(RINK_AIM)
    expect(off).toBeLessThan(0.6)
    expect(a.hits.filter(h => h.kind === 'melee').length).toBeLessThanOrEqual(1)
    a.run(0.2)
    expect(m.rink.on).toBe(false)
  })

  it('hits who stands still; a perfect block ends it, and the pillar stuns it for longer', () => {
    const a = arena(1)
    beginBrute(a.w, a.e, a.m, 'rink', a.room)
    a.run(20, () => a.e.state === 'engage' || a.e.state === 'stun')
    expect(a.hits.filter(h => h.kind === 'melee').length).toBeGreaterThanOrEqual(2)
    a.done()

    const b = arena(1, 'parry')
    beginBrute(b.w, b.e, b.m, 'rink', b.room)
    b.run(20, () => b.e.state === 'stun')
    b.run(0.1)
    expect(b.m.rink.on).toBe(false)
    b.done()

    const c = arena(2)
    beginBrute(c.w, c.e, c.m, 'rink', c.room)
    c.run(25, () => c.e.state === 'stun', () => {
      const { e, post, w } = c
      const d = Math.hypot(post.x - e.x, post.z - e.z) || 1
      w.player.x = post.x + ((post.x - e.x) / d) * (1.2 + PLAYER_R)
      w.player.z = post.z + ((post.z - e.z) / d) * (1.2 + PLAYER_R)
    })
    c.done()
    expect(c.e.state).toBe('stun')
    expect(c.e.stunT).toBeGreaterThan(2)
    expect(c.hits.filter(h => h.kind === 'melee').length).toBe(0)
  })
})
