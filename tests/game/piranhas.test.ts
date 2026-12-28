// The Tidewater Locks' piranhas (`sim/stages/piranhas.ts`), the water that
// swallows plasma, and the ferries over the gaps.
import { describe, expect, it, vi } from 'vitest'
vi.mock('@/use/useAds', () => ({ showMidgameAd: async () => {} }))
vi.mock('@/use/useAdGate', () => ({ canShowInterstitial: () => false, markInterstitialShown: () => {} }))
vi.mock('@/use/useCrazyGames', () => ({ triggerHappytime: () => {} }))
vi.mock('@/game/engine/app', () => ({ app: { setMode: () => {}, setWanted: () => {} } }))

import { Group, Scene } from 'three'
import { CELL, cellCenter, type MapData, type WaterZone } from '@/game/world/levelGen'
import { createNav, groundAt } from '@/game/world/nav'
import { generateTidewaterLocks } from '@/game/world/stages/tide'
import { THEMES } from '@/game/world/themes'
import { SECTOR_BY_ID } from '@/game/data/regions'
import { ClimbRun, type ClimbBody, type ClimbHost } from '@/game/sim/climb'
import { WaterFeature, DROWN_COST, DROWN_TICK } from '@/game/sim/stages/water'
import { BITE_COST, BITE_GAP, CALM_BITE, Piranhas, TELL } from '@/game/sim/stages/piranhas'
import { piranhaParts } from '@/game/models/stageProps/piranha'
import { coplanarOverlaps } from './coplanar'
import type { Shot } from '@/game/sim/world'

// (The hand it was drawn in, not its mirror: the cells below are its own)
const map = [0, 1, 2, 3, 4, 5, 6, 7].map(n => generateTidewaterLocks(n * 7919)).find(m => m.terrain!.water!.find(z => z.valve)!.i0 === 18)!
const t = map.terrain!
const DT = 1 / 60
const body = (x: number, z: number, y: number): ClimbBody => ({
  x, z, y, vx: 0, vz: 0, vy: 0, yaw: 0, ground: true, ladder: -1, plat: -1, air: 0, safeY: y, mantle: 0, mx: 0, mz: 0, path: null
})
type Hit = { dmg: number; blockable: boolean; at: number }
const hostFor = (m: MapData, o: { hits?: Hit[]; said?: string[]; answer?: 'hit' | 'parry'; bolts?: number[]; flood?: () => boolean } = {}) => {
  const scene = new Scene()
  const noop = () => {}
  const host = {
    nav: createNav(m), map: m, theme: THEMES.tide, combat: { maxHp: 100 }, fx: { sparks: noop, riseRing: noop, emit: noop },
    markers: { spawn: noop, lane: noop, aim: noop, keep: noop, cancelIf: noop }, shocks: { spawn: noop }, clock: 0,
    // (The mission's own 0.8 s of grace after a hit)
    hitPlayer: (_e: unknown, dmg: number, q: { blockable: boolean }) => {
      const last = o.hits?.[o.hits.length - 1]
      if (last && host.clock - last.at < 0.8) return 'miss'
      o.hits?.push({ dmg, blockable: q.blockable, at: host.clock })
      return o.answer ?? 'hit'
    },
    sfx: noop, shake: noop, onPickup: (_k: string, n: number) => { o.bolts?.push(n) }, propParent: () => scene, scene, time: 0,
    level: { root: new Group(), rooms: [], sky: null, bounds: [], owner: new Int16Array(0) }, enemyLevel: 1, encounters: SECTOR_BY_ID.tide.encounters,
    addEnemy: noop, say: (l: string) => { o.said?.push(l) }, bossFlood: o.flood
  }
  return host as unknown as ClimbHost & { clock: number }
}
const lock = t.water!.find(z => z.valve)!
const channel = t.water!.find(z => z.room === 5)!
const arena = t.water!.find(z => z.tame)!
const shot = (x: number, y0: number, z: number, y1: number, kind = 'pellet'): Shot =>
  ({ px: x, py: y0, pz: z, x, y: y1, z, radius: 0.12, kind, color: '#fff' }) as unknown as Shot
/** One school on its own, Flux at a spot, for `s` seconds. */
const run = (def: WaterZone, p: ClimbBody, s: number, level: number, o: Parameters<typeof hostFor>[1] = {}, each?: (q: Piranhas) => void) => {
  const host = hostFor(map, o)
  const q = new Piranhas(host, def)
  for (let n = 0; n < s / DT; n++) {
    host.clock = n * DT
    q.update(DT, n * DT, level, p, true)
    each?.(q)
  }
  return q
}
const inLock = () => body(cellCenter(21), cellCenter(15), t.floor[15 * map.w + 21]!)

describe('the piranhas', () => {
  it('live in the Shallows, the tide steps, the lock, the channel, the canal, the pool, the jetty; a few tame ones with the Tide Master', () => {
    expect(t.water!.filter(z => z.fish && !z.tame).map(z => [z.room, z.fish])).toEqual([[1, 2], [2, 4], [4, 5], [5, 5], [6, 3], [7, 3], [8, 4]])
    expect(arena.room).toBe(map.rooms.find(r => r.role === 'boss')!.id)
    expect(arena.fish).toBe(3)
  })

  it('keep to their water: never in a wall, an island or a dry step, whatever they do', () => {
    for (const def of t.water!.filter(z => z.fish)) {
      const cx = (def.i0 + def.i1 + 1) / 2 * CELL
      const cz = (def.j0 + def.j1 + 1) / 2 * CELL
      const p = body(cx, cz, Math.max(def.hi - 1, groundAt(map, cx, cz)))
      run(def, p, 12, def.hi, {}, q => {
        for (const f of q.fish) {
          if (f.state === 'leap') continue
          expect(groundAt(map, f.x, f.z), `room ${def.room}`).toBeLessThan(f.y)
          expect(f.y).toBeLessThanOrEqual(def.hi + 0.8)
        }
      })
    }
  })

  it('swim round him first and glow before each bite; a full school hurts about as much as the drowning did', () => {
    const hits: Hit[] = []
    let told = 0
    let rushed = 0
    const was = new Map<unknown, string>()
    const p = inLock()
    run(lock, p, 40, lock.hi, { hits }, q => {
      for (const f of q.fish) {
        const w = was.get(f)
        if (f.state === 'dart' && w !== 'dart') w === 'tell' ? told++ : rushed++
        was.set(f, f.state)
      }
    })
    expect(rushed).toBe(0)
    expect(told).toBeGreaterThan(10)
    expect(hits[0]!.at).toBeGreaterThan(TELL)
    expect(hits.every(h => h.blockable && h.dmg === 100 * BITE_COST)).toBe(true)
    const perSecond = hits.reduce((n, h) => n + h.dmg, 0) / 40
    const drowning = 100 * DROWN_COST / DROWN_TICK
    console.log('lock: harm a second', perSecond.toFixed(2), 'drowning', drowning)
    expect(perSecond).toBeGreaterThan(drowning * 0.6)
    expect(perSecond).toBeLessThan(drowning * 1.15)
  })

  it('miss one who keeps moving far more often', () => {
    const still: Hit[] = []
    const moving: Hit[] = []
    run(lock, inLock(), 30, lock.hi, { hits: still })
    const p = inLock()
    const x0 = p.x
    let n = 0
    run(lock, p, 30, lock.hi, { hits: moving }, () => { n++; p.x = x0 + Math.sin(n * DT * 1.4) * 2.6; p.z = cellCenter(15) + Math.cos(n * DT * 1.4) * 2.6 })
    console.log('hits: still', still.length, 'moving', moving.length)
    expect(moving.length).toBeLessThan(still.length * 0.75)
  })

  it('leave him alone on an island and on the steps over the water', () => {
    const hits: Hit[] = []
    run(channel, body(cellCenter(9), cellCenter(14), t.floor[14 * map.w + 9]!), 20, channel.hi, { hits })
    expect(hits).toHaveLength(0)
  })

  it('leap at him over the gap on the ferry, over its deck and back into the water', () => {
    const hits: Hit[] = []
    let top = -Infinity
    const y = t.floor[14 * map.w + 9]!
    run(channel, body(cellCenter(11), cellCenter(14), y), 30, channel.hi, { hits }, q => {
      for (const f of q.fish) if (f.state === 'leap') top = Math.max(top, f.y)
    })
    console.log('ferry: hits in 30 s', hits.length)
    expect(hits.length).toBeGreaterThan(3)
    expect(top).toBeGreaterThan(y + 0.5)
    expect(top).toBeLessThan(y + 2.2)
  })

  it('with the Tide Master: half the bite and less than a third as much harm a second; none at low tide; rarer still in his flood', () => {
    const p = body(cellCenter(4), cellCenter(40), 0)
    const [a, b, dry]: [Hit[], Hit[], Hit[]] = [[], [], []]
    run(arena, p, 60, arena.hi, { hits: a })
    run(arena, p, 60, arena.hi, { hits: b, flood: () => true })
    const low = run(arena, p, 20, 0.1, { hits: dry })
    console.log('arena: hits a minute', a.length, 'in his flood', b.length)
    expect(a.length).toBeGreaterThan(3)
    expect(a.every(h => h.dmg === Math.round(100 * BITE_COST * CALM_BITE))).toBe(true)
    expect(a.reduce((n, h) => n + h.dmg, 0) / 60).toBeLessThan(100 * BITE_COST / BITE_GAP / 3)
    expect(b.length).toBeLessThan(a.length)
    expect(dry).toHaveLength(0)
    expect(low.school.root.visible).toBe(false)
  })

  it('break on a parry; a low-poly body without coplanar faces', () => {
    const q = run(lock, inLock(), 30, lock.hi, { hits: [], answer: 'parry' })
    expect(q.left).toBe(0)
    const parts = piranhaParts()
    expect(coplanarOverlaps(parts)).toBe(0)
    const tris = parts.reduce((n, g) => n + (g.index ? g.index.count : g.attributes.position!.count) / 3, 0)
    console.log('triangles', tris)
    expect(tris).toBeLessThan(200)
  })
})

describe('plasma and water', () => {
  const feature = (o = {}) => {
    const f = new WaterFeature(hostFor(map, o), t)
    f.update(DT, 0, body(0, 0, 0), true)
    return f
  }
  const at = (f: WaterFeature) => f.zones.find(z => z.def === lock)!

  it('a shot from above ends at the surface; one over it flies on; a special weapon goes through', () => {
    const f = feature()
    const [x, z, y] = [cellCenter(21) + 0.7, cellCenter(17) + 0.4, lock.hi]
    at(f).fish!.fish.forEach(q => { q.gone = true })
    const s = shot(x, y + 0.3, z, y - 0.3)
    expect(f.shot(s)).toBe(true)
    expect(s.y).toBeCloseTo(y)
    expect(f.shot(shot(x, y + 0.6, z, y + 0.2))).toBe(false)
    expect(f.shot(shot(x, y + 0.3, z, y - 0.3, 'special'))).toBe(false)
    // An island's floor is none of it
    expect(f.shot(shot(cellCenter(9), channel.hi + 0.3, cellCenter(14), channel.hi - 0.3))).toBe(false)
  })

  it('only a fish at the surface can be shot, and it stays dead through a save', () => {
    const bolts: number[] = []
    const f = feature({ bolts })
    const [q] = at(f).fish!.fish
    q!.y = lock.hi - 1
    q!.up = false
    for (const o of at(f).fish!.fish.slice(1)) o.gone = true
    f.shot(shot(q!.x, lock.hi + 0.5, q!.z, lock.hi - 1.2))
    expect(q!.gone).toBe(false)
    q!.y = lock.hi - 0.08
    const aim = f.aimAt(q!.x, lock.hi + 1.5, q!.z + 4, 0, -1.5 / 4.3, -4 / 4.3, 0.3)
    expect(aim!.x).toBeCloseTo(q!.x)
    expect(f.shot(shot(q!.x, lock.hi + 0.5, q!.z, lock.hi - 0.4))).toBe(true)
    expect(q!.gone).toBe(true)
    expect(bolts.length).toBe(1)
    const g = feature()
    g.restore(f.save())
    expect(at(g).fish!.left).toBe(0)
  })

  it('the deep water drowns him only where no school hunts him; Atlas names the fish at the first pool', () => {
    const hits: Hit[] = []
    const said: string[] = []
    const host = hostFor(map, { hits, said })
    const f = new WaterFeature(host, t)
    const p = inLock()
    const go = (s: number) => { for (let n = 0; n < s / DT; n++) { host.clock += DT; f.update(DT, host.clock, p, true) } }
    go(6)
    expect(hits.length).toBeGreaterThan(0)
    expect(hits.every(h => h.blockable)).toBe(true)
    at(f).fish!.fish.forEach(q => { q.gone = true })
    hits.length = 0
    go(3)
    expect(hits.length).toBeGreaterThan(1)
    expect(hits.every(h => !h.blockable)).toBe(true)
    const pond = t.water!.find(z => z.fish)!
    Object.assign(p, body(cellCenter(pond.i0) - 2, cellCenter(pond.j0), t.floor[pond.j0 * map.w + pond.i0]! + 0.85))
    go(0.2)
    expect(said).toContain('hint.tide.piranha')
  })
})

describe('the ferries', () => {
  it('three on floats that swim in the water: two over the channel, one to the jetty; each leaves from beside a landing', () => {
    for (let seed = 1; seed < 9; seed++) {
      const m = generateTidewaterLocks(seed * 7919)
      const rafts = m.terrain!.lifts.filter(l => l.raft)
      expect(rafts.map(l => l.room)).toEqual([5, 5, 8])
      for (const l of rafts) {
        const w = m.terrain!.water!.find(z => z.room === l.room)!
        expect(l.ay - l.raft!).toBeCloseTo(w.hi)
        for (const [x, z] of [[l.ax, l.az], [l.bx, l.bz]] as const) {
          expect([x - CELL, x + CELL].some(q => Math.abs(groundAt(m, q, z) - l.ay) < 1e-6)).toBe(true)
        }
      }
    }
  })

  it('carry him over the channel: he only waits, steps on, waits, and steps off', () => {
    const host = hostFor(map)
    const c = new ClimbRun(host, 1)
    const lift = t.lifts.find(l => l.raft)!
    const dir = Math.sign(lift.bx - lift.ax)
    const p = body(lift.ax - dir * CELL, lift.az, lift.ay)
    const out: [number, number] = [0, 0]
    let time = 0
    let over = 0
    let docked = 0
    let leaving = false
    const goal = lift.bx + dir * CELL
    for (; time < 25 && Math.abs(p.x - goal) > 0.4; time += DT) {
      c.update(DT, time, p, true)
      const pl = host.nav.plats![t.lifts.indexOf(lift)]!
      const mid = (pl.x0 + pl.x1) / 2
      const on = p.plat >= 0
      if (on) over++
      const near = Math.abs(mid - lift.ax) < 0.05
      docked = near ? docked + DT : 0
      const far = Math.abs(mid - lift.bx) < 0.05
      // (It has only just come in: time enough to step on)
      if (on && far) leaving = true
      const want = leaving ? goal : on ? mid : docked > 0 && (docked < 0.5 || (p.x - lift.ax) * dir > 0.4 - CELL) ? mid : lift.ax - dir * CELL
      const v = Math.max(-4, Math.min(4, (want - p.x) * 6))
      p.vx = v
      p.vz = 0
      c.stepBody(p, out, 0, 0, DT, false)
      p.x = out[0]
      p.z = out[1]
      expect(p.y, `at ${time.toFixed(1)} s`).toBeGreaterThan(lift.ay - 0.7)
    }
    console.log('over in', time.toFixed(1), 's')
    expect(over).toBeGreaterThan(60)
    expect(Math.abs(p.x - goal)).toBeLessThan(0.5)
  })
})
