// @vitest-environment jsdom
// The Arc Spider's reel (#253: a thread along a marked lane that hauls Flux in to
// its bite; a shield cuts it, the pillar stops it) and its walls (owner,
// 2026-12-28): a hall three times as high with a ceiling, where it hides and
// shoots until it has lost a fifth of its health, and lets its brood down.

import { describe, expect, it, vi } from 'vitest'

vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})
import { generateStage } from '@/game/world/stages'
import { cellCenter, CELL, generateMap, roofOfRoom, roofAt, WALL_H } from '@/game/world/levelGen'
import { generateClimb } from '@/game/world/climbGen'
import { HALL_TIMES, raiseSpiderHall } from '@/game/world/spiderHall'
import { OFF } from '@/game/sim/miniBoss/spiderWalls'
import { steady } from '@/game/sim/enemies'
import { createNav, groundAt, hasLineOfSight } from '@/game/world/nav'
import { createMiniBoss, startMiniBoss, updateMiniBoss, syncMiniBoss } from '@/game/sim/miniBosses'
import {
  ARC_SPIDER, beginSpider, BROOD, BROOD_MAX, HANG_AT, HANG_BOLT_R, HANG_FALL, HANG_STUN, HANG_WARN, REEL_HAUL, REEL_TELE, WEB_R, type SpiderMem
} from '@/game/sim/miniBoss/arcSpider'
import { EYE_H, PITCH_MAX_HALL, PLAYER_R } from '@/game/sim/constants'
import type { Enemy, World } from '@/game/sim/world'
import { mulberry32 } from '@/game/world/rng'

type Answer = 'hit' | 'block' | 'parry' | 'miss'
type Mark = { t: number; x: number; z: number; r: number; dur: number }

const arena = (seed: number, answer: (kind: string) => Answer = () => 'hit', map = generateStage('volt', 1)) => {
  const ch = map.challenge!
  const room = map.rooms[ch.room]!
  const box = [room.x0 * CELL, room.z0 * CELL, (room.x0 + room.w) * CELL, (room.z0 + room.h) * CELL] as const
  const post = map.pillars.find(p => p.x > box[0] && p.x < box[2] && p.z > box[1] && p.z < box[3])!
  const e = createMiniBoss(ARC_SPIDER, 8, cellCenter(ch.at[0]), cellCenter(ch.at[1]), room)
  e.floor = groundAt(map, e.x, e.z)
  const hits: Array<{ t: number; kind: string; blockable: boolean; x: number; z: number; attack: string; at: string }> = []
  const marks: Mark[] = []
  const lanes: number[] = []
  const pull = { x: 0, z: 0, v: 0, t: 0 }
  const brood: Enemy[] = []
  const stub = () => {}
  startMiniBoss(e)
  // (The fight makes its memory anew)
  const m = e.challenge!.mem as SpiderMem
  const w = {
    map, nav: createNav(map), time: 0, player: { x: (box[0] + box[2]) / 2, y: e.floor, z: (box[1] + box[3]) / 2, yaw: 0, pitch: 0 }, combat: {}, enemies: [e],
    fx: { emit: stub, sparks: stub, orbBurst: stub, flash: stub, riseRing: stub },
    markers: { spawn: (x: number, z: number, r: number, dur: number) => marks.push({ t: w.time, x, z, r, dur }), release: stub, lane: () => lanes.push(w.time), aim: stub, keep: stub, cancelIf: stub },
    shocks: { spawn: stub }, shake: stub, lobShell: stub, sfx: stub, slowPlayer: stub, addEnemy: (o: Enemy) => brood.push(o),
    pull: (x: number, z: number, v: number, t: number) => Object.assign(pull, { x, z, v, t }),
    hitPlayer: (_s: unknown, _d: number, h: { kind: string; blockable: boolean }) => {
      hits.push({ t: w.time, kind: h.kind, blockable: h.blockable, x: w.player.x, z: w.player.z, attack: e.attack, at: e.attack === 'reel' ? m.reel.at : e.attack })
      return answer(h.kind)
    }
  } as unknown as World
  const dice = vi.spyOn(Math, 'random').mockImplementation(mulberry32(seed))
  const run = (secs: number, on?: () => boolean, move?: () => void): void => {
    for (let k = 0; k < secs * 60; k++) {
      w.time += 1 / 60
      move?.()
      if (pull.t > 0) {
        pull.t -= 1 / 60
        const [dx, dz] = [pull.x - w.player.x, pull.z - w.player.z]
        const d = Math.hypot(dx, dz)
        if (d > 1.2) { w.player.x += (dx / d) * pull.v / 60; w.player.z += (dz / d) * pull.v / 60 }
      }
      updateMiniBoss(w, e, 1 / 60)
      syncMiniBoss(e, 1, w.time)
      // (Its brood's own fight is `enemies.ts`: here they only come down)
      for (const o of brood) if (o.state === 'act' && o.hopT && (o.st += 1 / 60) >= o.hopT) { o.hopT = undefined; o.state = 'engage'; o.y = 0 }
      if (on?.()) return
    }
  }
  run(5, () => e.state === 'engage')
  return { w, e, m, map, brood, room, box, post, hits, marks, lanes, run, done: () => dice.mockRestore() }
}

describe('the Arc Spider\'s reel', () => {
  it('hauls him in to its bite, warned both times; a shield cuts the thread; the pillar and a step aside spare him', () => {
    const a = arena(1)
    beginSpider(a.w, a.e, a.m, 'reel', a.room)
    expect(a.e.teleRed).toBe(false)
    expect(a.e.teleDur).toBeGreaterThanOrEqual(REEL_TELE * 0.99)
    expect(a.lanes.length).toBe(1)
    let haul = 0
    a.run(5, () => { if (a.e.state === 'tele' && a.m.reel.at === 'haul') haul++; return a.e.state === 'recover' })
    a.done()
    expect(a.hits.map(h => h.at)).toEqual(['shoot', 'bite'])
    expect(a.hits.every(h => h.blockable)).toBe(true)
    expect(haul / 60).toBeGreaterThan(0.45)
    expect(haul / 60).toBeLessThan(REEL_HAUL + 0.1)

    const b = arena(1, () => 'block')
    beginSpider(b.w, b.e, b.m, 'reel', b.room)
    b.run(5, () => b.e.state === 'recover')
    b.done()
    expect(b.hits.map(h => h.at)).toEqual(['shoot'])

    const c = arena(1)
    // Behind the pillar
    const d = Math.hypot(c.post.x - c.e.x, c.post.z - c.e.z)
    c.w.player.x = c.post.x + ((c.post.x - c.e.x) / d) * 1.4
    c.w.player.z = c.post.z + ((c.post.z - c.e.z) / d) * 1.4
    expect(hasLineOfSight(c.w.nav, c.e.x, c.e.z, c.w.player.x, c.w.player.z)).toBe(false)
    beginSpider(c.w, c.e, c.m, 'reel', c.room)
    c.run(5, () => c.e.state === 'recover')
    c.done()
    expect(c.hits.length).toBe(0)
  })
})

/** Every bolt and web that hit him came down where a mark lay, as it was full. */
const fair = (a: ReturnType<typeof arena>): void => {
  // (Its thread, its dash and its pylons' lines have lanes)
  for (const h of a.hits.filter(h => h.at === 'hang' || h.at === 'web')) {
    expect(a.marks.some(k => Math.hypot(k.x - h.x, k.z - h.z) < k.r + PLAYER_R + 0.05 && Math.abs(k.t + k.dur - h.t) < 0.12), `${h.at} at ${h.t}`).toBe(true)
  }
}

describe('the Arc Spider\'s hall', () => {
  it.each(['volt stage', 'volt tower'])('has walls three times as high and a ceiling just under their tops (%s)', (what) => {
    const at = (raise: boolean) => {
      const map = what === 'volt stage' ? generateStage('volt', 3) : generateClimb(5, true)
      return raise ? raiseSpiderHall(map) : map
    }
    const map = at(true)
    const id = map.challenge!.room
    const r = map.rooms[id]!
    const floor = map.terrain!.floor[r.z0 * map.w + r.x0]!
    expect(map.terrain!.wallTop[id]! - floor).toBe(5 * HALL_TIMES)
    const roof = roofOfRoom(map, id)
    expect(roof).toBeLessThan(map.terrain!.wallTop[id]! - 0.2)
    expect(roof - floor).toBeGreaterThan(14)
    expect(roofAt(map, cellCenter(r.x0), cellCenter(r.z0))).toBe(roof)
    // Every other room as it was, and raised but once
    expect(map.terrain!.roofs!.length).toBe(1)
    expect(raiseSpiderHall(map).terrain!.roofs!.length).toBe(1)
    if (what === 'volt tower') at(false).terrain!.wallTop.forEach((y, k) => { if (k !== id) expect(map.terrain!.wallTop[k]).toBe(y) })
  })
})

describe('the Arc Spider on its walls', () => {
  it.each([1, 2, 3])('goes up to hide only once it is hurt; six moves in all (seed %d)', (seed) => {
    const a = arena(seed)
    const seen: string[] = []
    let was = ''
    const log = (): boolean => {
      if (a.e.state === 'tele' && was !== 'tele' && !(a.e.attack === 'reel' && a.m.reel.at === 'haul')) seen.push(a.e.attack)
      was = a.e.state
      // (Shot at up there, as he would)
      if (a.e.attack === 'hang' && a.m.hang.at === 'rest') a.e.hp -= a.e.maxHp * 0.0012
      return false
    }
    const [cx, cz] = [a.w.player.x, a.w.player.z]
    const move = (): void => { a.w.player.x = cx + Math.sin(a.w.time * 0.7) * 4; a.w.player.z = cz + Math.cos(a.w.time * 0.7) * 4 }
    a.run(40, log, move)
    expect(seen).not.toContain('hang')
    const before = seen.splice(0)
    a.e.hp = Math.floor(a.e.maxHp * HANG_AT) - 1
    a.run(75, log, move)
    a.done()
    expect(seen.slice(0, 2)).toContain('hang')
    expect([...new Set([...before, ...seen])].sort(), [...before, '|', ...seen].join(' ')).toEqual(['brood', 'dash', 'hang', 'pylons', 'reel', 'web'])
    expect(seen.filter(s => s === 'hang').length).toBeLessThan(seen.length / 2)
    fair(a)
  })

  it.each([1, 2, 3, 4])('races up and along the ceiling with its feet on it, and stays up there, only shooting (seed %d)', (seed) => {
    const a = arena(seed)
    const { e, m, w, map, room } = a
    beginSpider(w, e, m, 'hang', a.room)
    const roof = roofOfRoom(map, a.map.challenge!.room) - e.floor!
    const on = new Set<string>()
    const rests: Array<{ y: number; look: number; d: number }> = []
    let top = 0
    let fast = 0
    let was = m.hang.at
    a.run(1.5, () => m.hang.at === 'run')
    a.run(40, () => {
      // Its middle never nearer to a wall, the ceiling or the pillar than its legs are long
      const [x0, z0, x1, z1] = a.box
      const c = e.y + OFF
      expect(Math.min(e.x - x0, x1 - e.x, e.z - z0, z1 - e.z)).toBeGreaterThan(OFF - 0.02)
      expect(c).toBeLessThan(roof - OFF + 0.02)
      if (e.y < 4) expect(Math.hypot(e.x - a.post.x, e.z - a.post.z)).toBeGreaterThan(a.post.r + 1.3)
      top = Math.max(top, e.y)
      if (e.y > 1.6) fast = Math.max(fast, Math.hypot(e.x - e.px, e.y - e.py, e.z - e.pz) * 60)
      expect(steady(e)).toBe(true)
      expect(e.state).toBe('act')
      if (m.hang.at === 'rest' && was !== 'rest') {
        on.add(String(m.spot.on))
        const d = Math.hypot(e.x - w.player.x, e.z - w.player.z)
        rests.push({ y: e.y, d, look: Math.atan2(e.y + OFF - EYE_H, d) })
      }
      was = m.hang.at
      return false
    }, () => {
      w.player.x = cellCenter(room.x0 + 3) + Math.sin(w.time * 0.5) * 3
      w.player.z = cellCenter(room.z0 + 3) + Math.cos(w.time * 0.5) * 3
    })
    a.done()
    expect(top).toBeGreaterThan(roof - 3)
    expect(fast).toBeGreaterThan(9)
    expect(fast).toBeLessThan(15)
    // Ceiling and walls, several places, none over his head or past where he can look
    expect(on.has('roof')).toBe(true)
    expect(on.size).toBeGreaterThan(1)
    expect(rests.length).toBeGreaterThan(4)
    for (const r of rests) {
      expect(r.y, 'out of reach').toBeGreaterThan(2)
      expect(r.look).toBeLessThan(PITCH_MAX_HALL - 0.05)
    }
    const bolts = a.marks.filter(k => k.r === HANG_BOLT_R)
    expect(bolts.length).toBeGreaterThan(12)
    for (const k of bolts) expect(k.dur).toBeGreaterThanOrEqual(HANG_WARN)
    expect(a.hits.length).toBeGreaterThan(2)
    expect(a.hits.every(h => h.kind === 'aoe')).toBe(true)
    fair(a)
  })

  it('out of each ring at a walk, he is hardly touched', () => {
    const b = arena(2)
    beginSpider(b.w, b.e, b.m, 'hang', b.room)
    b.run(25, undefined, () => {
      const p = b.w.player
      const near = b.marks.filter(k => k.r !== WEB_R && b.w.time < k.t + k.dur + 0.05 && b.w.time > k.t + 0.25 && Math.hypot(p.x - k.x, p.z - k.z) < k.r + PLAYER_R + 0.3)
      if (!near.length) return
      let [x, z] = [0, 0]
      for (const k of near) { const d = Math.hypot(p.x - k.x, p.z - k.z) || 1; x += (p.x - k.x + 0.01) / d; z += (p.z - k.z) / d }
      const l = Math.hypot(x, z) || 1
      p.x = Math.min(b.box[2] - PLAYER_R, Math.max(b.box[0] + PLAYER_R, p.x + (x / l) * 4.7 / 60))
      p.z = Math.min(b.box[3] - PLAYER_R, Math.max(b.box[1] + PLAYER_R, p.z + (z / l) * 4.7 / 60))
    })
    b.done()
    expect(b.hits.length).toBeLessThanOrEqual(3)
  })

  it.each([1, 2, 3, 4, 5])('a fifth of its health gone, it falls out of the roof and lies there for three seconds (seed %d)', (seed) => {
    const a = arena(seed)
    const { e, m, w } = a
    beginSpider(w, e, m, 'hang', a.room)
    a.run(12, () => m.hang.at === 'rest' && m.bolts.length > 0)
    // (Wherever it is: over the pillar too)
    if (seed === 5) { e.x = a.post.x + 0.1; e.z = a.post.z }
    e.hp -= Math.floor(e.maxHp * HANG_FALL) - 1
    a.run(0.05)
    expect(e.state).toBe('act')
    e.hp -= 2
    a.run(0.05)
    expect(e.state).toBe('stun')
    const n = a.hits.length
    a.run(2, () => e.y === 0)
    const lands = w.time
    expect(Math.hypot(e.x - a.post.x, e.z - a.post.z)).toBeGreaterThan(a.post.r + e.def.radius - 0.05)
    a.run(5, () => e.state !== 'stun')
    a.done()
    expect(w.time - lands).toBeGreaterThan(HANG_STUN - 0.1)
    expect(w.time - lands).toBeLessThan(HANG_STUN + 0.4)
    expect(a.hits.length).toBe(n)
    expect(m.bolts.length).toBe(0)
    expect(e.y).toBe(0)
    expect(e.mo.spot ?? null).toBe(null)
  })

  it.each([1, 2, 3])('lets its brood down on threads, a few at a time, and walks down again (seed %d)', (seed) => {
    const a = arena(seed)
    const { e, m, w, brood } = a
    const [x0, z0, x1, z1] = a.box
    let up = 0
    for (let k = 0; k < 4; k++) {
      beginSpider(w, e, m, 'brood', a.room)
      expect(e.teleRed).toBe(false)
      a.run(15, () => { up = Math.max(up, e.y); return e.state === 'recover' })
      expect(e.state).toBe('recover')
      expect(e.y).toBe(0)
      expect(e.x > x0 + 1 && e.x < x1 - 1 && e.z > z0 + 1 && e.z < z1 - 1).toBe(true)
      expect(brood.length).toBe(Math.min(BROOD_MAX, BROOD * (k + 1)))
    }
    expect(up).toBeGreaterThan(9)
    for (const o of brood) {
      expect(o.optional).toBe(true)
      expect(Math.hypot(o.tx - w.player.x, o.tz - w.player.z)).toBeGreaterThan(2)
      expect(o.tx > x0 && o.tx < x1 && o.tz > z0 && o.tz < z1).toBe(true)
    }
    // It dies: so do they
    e.hp = 0
    e.state = 'dead'
    e.deathT = 0
    a.run(0.1)
    a.done()
    expect(brood.every(o => o.state === 'dead')).toBe(true)
  })

  it('without a ceiling (a flat labyrinth) it keeps to the walls', () => {
    let map = generateMap({ seed: 1, rooms: 8, boss: false, challenge: true })
    for (let k = 2; !map.challenge; k++) map = generateMap({ seed: k, rooms: 8, boss: false, challenge: true })
    const a = arena(1, () => 'miss', raiseSpiderHall(map))
    beginSpider(a.w, a.e, a.m, 'hang', a.room)
    const on = new Set<string>()
    a.run(30, () => {
      if (a.m.hang.at === 'rest') on.add(String(a.m.spot.on))
      expect(a.e.y + OFF).toBeLessThan(WALL_H)
      return false
    })
    a.done()
    expect(on.has('roof')).toBe(false)
    expect(on.size).toBeGreaterThan(1)
  })
})
