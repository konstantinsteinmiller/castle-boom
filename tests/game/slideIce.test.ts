import { describe, expect, it } from 'vitest'
import { Group, Scene } from 'three'
import { CELL, Cell, cellCenter, type MapData } from '@/game/world/levelGen'
import { createNav, floorAt, STEP_UP } from '@/game/world/nav'
import { generateGlacier, SLIDE_BLOCK_TOP, SLIDE_BOARDS, SLIDE_PRIZE_UP } from '@/game/world/stages/cryo'
import { ClimbRun, walkBlend, type ClimbBody, type ClimbHost } from '@/game/sim/climb'
import { slideFrom, SlideIceFeature, WAYS } from '@/game/sim/stages/slideIce'
import { buildSlideBlocks, buildSlidePlates } from '@/game/models/stageProps/slideIce'
import { THEMES } from '@/game/world/themes'
import { SECTOR_BY_ID } from '@/game/data/regions'
import { WALK_SPEED } from '@/game/sim/constants'
import { levelBlueprint } from './slideHelp'
import { coplanarPairs } from './coplanar'

// The slide puzzle of Glacier Run (#245): no steering while sliding, always
// solvable, never a dead end, an epic cannon for it, and a way round.

const SEEDS = Array.from({ length: 24 }, (_, i) => (i * 2654435761 + 1013904223) >>> 0)
const DT = 1 / 60
const at = (m: MapData, c: readonly [number, number]) => c[1] * m.w + c[0]
const { hostFor, body } = levelBlueprint(THEMES.cryo, SECTOR_BY_ID.cryo.encounters, () => new Scene(), () => new Group())

/** Every plate Flux can stop on from `starts`, with the pushes to it, the
 *  fewest pushes to the goal's stair, and where each push leads. */
const explore = (m: MapData, starts: number[]) => {
  const goal = at(m, m.terrain!.slideGoal!)
  const dist = new Map<number, number>()
  const next = new Map<number, number[]>()
  const q: number[] = []
  let best = Infinity
  let finals = 0
  for (const s of starts) if (!dist.has(s)) { dist.set(s, 0); q.push(s) }
  for (let n = 0; n < q.length; n++) {
    const k = q[n]!
    const to: number[] = []
    for (const [di, dj] of WAYS) {
      const r = slideFrom(m, k, di, dj)
      if (r.to === k) continue
      to.push(r.to)
      if (r.out) {
        if (r.to === goal) { finals++; best = Math.min(best, dist.get(k)! + 1) }
      } else if (!dist.has(r.to)) { dist.set(r.to, dist.get(k)! + 1); q.push(r.to) }
    }
    next.set(k, to)
  }
  return { dist, next, best, finals, goal }
}
/** Down the stairs, or over a ledge's edge: where the run-up ends. */
const entries = (m: MapData) => {
  const t = m.terrain!
  const stairs = slideFrom(m, at(m, t.slideFoot!), 0, 1).to
  const drops: number[] = []
  for (let k = 0; k < t.slide!.length; k++) {
    if (!t.slide![k] || m.navBlock[k]) continue
    for (const [di, dj] of WAYS) {
      const from = k - dj * m.w - di
      const h = t.floor[from]! - t.floor[k]!
      if (m.cell[from] === Cell.Room && !t.slide![from] && !t.ramp[from] && Math.abs(h - 1.5) < 0.01) drops.push(slideFrom(m, k, di, dj).to)
    }
  }
  return { stairs, drops }
}

describe('the slide puzzle\'s boards', () => {
  it('every board turns up over the seeds, in both hands', () => {
    const maps = SEEDS.map(s => generateGlacier(s))
    expect(new Set(maps.map(m => JSON.stringify(m.terrain!.slideBlocks!.map(b => b.j)))).size).toBe(SLIDE_BOARDS.length)
    expect(new Set(maps.map(m => m.terrain!.slideFoot![0] < m.terrain!.slideGoal![0])).size).toBe(2)
  })

  it('is solved in six pushes from the stairs, no jump off a ledge makes it a walk-over, one last push gets out', () => {
    for (const s of SEEDS) {
      const m = generateGlacier(s)
      const e = entries(m)
      const a = explore(m, [e.stairs])
      expect(a.best, `seed ${s}`).toBe(6)
      expect(a.finals, `seed ${s}`).toBe(1)
      expect(e.drops.length).toBeGreaterThan(3)
      expect(explore(m, e.drops).best, `seed ${s} drops`).toBeGreaterThanOrEqual(4)
    }
  })

  it('has no dead end: from every plate he can stop on, the way out and the way back are both in reach', () => {
    for (const s of SEEDS) {
      const m = generateGlacier(s)
      const t = m.terrain!
      const e = entries(m)
      const a = explore(m, [e.stairs, ...e.drops])
      const back = at(m, t.slideFoot!) - m.w
      expect(explore(m, [e.stairs]).dist.size).toBeLessThanOrEqual(12)
      for (const k of a.dist.keys()) {
        const seen = new Set([k])
        const q = [k]
        while (q.length) for (const n of a.next.get(q.pop()!) ?? []) if (!seen.has(n)) { seen.add(n); q.push(n) }
        expect(seen.has(a.goal), `seed ${s} from ${k}: out`).toBe(true)
        expect(seen.has(back), `seed ${s} from ${k}: back`).toBe(true)
      }
    }
  })
})

describe('the room and the way round it', () => {
  it('the prize: an epic cannon five levels up, on the far ledge, out of reach from the way round', () => {
    for (const s of SEEDS.slice(0, 8)) {
      const m = generateGlacier(s)
      const t = m.terrain!
      const c = t.chests!.find(x => x.loot?.key === 'cryo.slide')!
      expect(c.loot).toEqual({ rarity: 'prototype', slot: 'buster', key: 'cryo.slide', up: 5 })
      expect(SLIDE_PRIZE_UP).toBe(5)
      // On foot from the Descent's door: down the lip is one way.
      const slide = t.sections.indexOf('slide')
      const d = m.doors.find(x => x.from === slide && x.to === slide + 1)!
      const seen = new Set<number>()
      const q = [d.j * m.w + d.i]
      while (q.length) {
        const k = q.pop()!
        if (seen.has(k)) continue
        seen.add(k)
        for (const [di, dj] of WAYS) {
          const n = k + dj * m.w + di
          if (m.cell[n] === Cell.Void || t.pit[n] || t.slide![n] || t.ramp[n]) continue
          if (t.floor[n]! - t.floor[k]! <= STEP_UP) q.push(n)
        }
      }
      expect(seen.has(Math.floor(c.z / CELL) * m.w + Math.floor(c.x / CELL))).toBe(false)
      // The whole way round was walked, all three rooms of it.
      for (const r of t.detours!) expect([...seen].some(k => m.room[k] === r), `room ${r}`).toBe(true)
    }
  })

  it('three guard rooms: a champion Guardroid, an elite Bulwark, a champion Glow Stalker; each shut until it falls', () => {
    const m = generateGlacier(SEEDS[0]!)
    const t = m.terrain!
    expect(t.detours).toHaveLength(3)
    expect(t.guards).toEqual(t.detours)
    const foes = t.detours!.map(r => t.foes.filter(f => f.room === r))
    expect(foes.map(f => f.map(x => [x.kind, !!x.champion, !!x.elite]))).toEqual([[['brute', true, false]], [['bulwark', false, true]], [['stalker', true, false]]])
    // One door on from each (the guards hold the first one found).
    for (const r of t.detours!) expect(m.doors.filter(d => d.from === r)).toHaveLength(1)
    // Longer than straight over the rink: three rooms and their corridors.
    // On the rink itself only the crate golem, asleep on a block of it (the drones come with his first step).
    const rink = t.foes.filter(f => t.sections[f.room] === 'slide')
    expect(rink.map(f => [f.kind, !!f.elite, f.perch])).toEqual([['golem', true, SLIDE_BLOCK_TOP]])
  })

  it('the plates are the only floor there, and nothing of the blocks lies in their plane', () => {
    const m = generateGlacier(1)
    const t = m.terrain!
    const cells: Array<{ x0: number; z0: number; y: number }> = []
    t.slide!.forEach((v, k) => { if (v) cells.push({ x0: (k % m.w) * CELL, z0: Math.floor(k / m.w) * CELL, y: t.floor[k]! }) })
    const blocks = buildSlideBlocks(t.slideBlocks!.map(b => ({ x: cellCenter(b.i), z: cellCenter(b.j), y: t.floor[b.j * m.w + b.i]! })))
    const parts = [buildSlidePlates(cells).mesh.geometry]
    blocks.traverse(o => { const g = (o as { geometry?: typeof parts[0] }).geometry; if (g && !parts.includes(g)) parts.push(g) })
    expect(parts.length).toBe(3)
    expect(coplanarPairs(parts, 0.01).length).toBe(0)
  })
})

describe('sliding', () => {
  /** Flux on the rink of a real map, driven the way the mission drives him. */
  const rig = (seed: number) => {
    const map = generateGlacier(seed)
    const host = hostFor(map)
    const run = new ClimbRun(host, 1)
    const f = run.features.find((x): x is SlideIceFeature => x instanceof SlideIceFeature)!
    // (The drones over the ice: `iceGolem.test.ts`)
    f.drones = true
    const foot = map.terrain!.slideFoot!
    const x = cellCenter(foot[0])
    const z = cellCenter(foot[1] - 2)
    const p: ClimbBody = body(x, z, floorAt(createNav(map), x, z))
    const out: [number, number] = [0, 0]
    /** One step with the stick at (sx, sz). */
    const step = (sx: number, sz: number) => {
      run.update(DT, 0, p, true)
      const locked = run.locksMove()
      const k = walkBlend(DT, false, !p.ground, run.moveMod(p).friction)
      p.vx += ((locked ? 0 : sx * WALK_SPEED) - p.vx) * k
      p.vz += ((locked ? 0 : sz * WALK_SPEED) - p.vz) * k
      run.stepBody(p, out, locked ? 0 : sx, locked ? 0 : sz, DT, false)
      p.x = out[0]
      p.z = out[1]
    }
    const cell = () => Math.floor(p.z / CELL) * map.w + Math.floor(p.x / CELL)
    const rest = (n = 240) => { for (let i = 0; i < n && (f.gliding || i < 2); i++) step(0, 0) }
    return { map, host, run, f, p, step, cell, rest }
  }

  it('goes down the stairs, slides to the first obstacle, and the stick does nothing on the way', () => {
    const r = rig(0)
    const want = slideFrom(r.map, at(r.map, r.map.terrain!.slideFoot!), 0, 1).to
    for (let n = 0; n < 200 && !r.f.gliding; n++) r.step(0, 1)
    expect(r.f.gliding).toBe(true)
    const x = cellCenter(r.map.terrain!.slideFoot![0])
    // Full stick sideways the whole glide: not a hand's breadth off his line.
    let top = 0
    for (let n = 0; n < 300 && r.f.gliding; n++) {
      r.step(1, 0)
      if (r.f.gliding) { expect(Math.abs(r.p.x - x)).toBeLessThan(0.1); top = Math.max(top, r.p.vz) }
    }
    expect(top).toBeGreaterThan(8)
    expect(r.cell()).toBe(want)
  })

  it('stops in the middle of the plate, and a push at a block goes nowhere', () => {
    const r = rig(0)
    for (let n = 0; n < 200 && !r.f.gliding; n++) r.step(0, 1)
    r.rest()
    for (let n = 0; n < 30; n++) r.step(0, 0)
    const k = r.cell()
    expect(Math.hypot(r.p.x - cellCenter(k % r.map.w), r.p.z - cellCenter(Math.floor(k / r.map.w)))).toBeLessThan(0.05)
    for (let n = 0; n < 60; n++) r.step(0, 1)
    expect(r.cell()).toBe(k)
    expect(r.f.gliding).toBe(false)
  })

  it('the shortest way, pushed by the stick, brings him up the far stairs onto his own feet, on every board', () => {
    for (const s of SEEDS.slice(0, 10)) {
      const r = rig(s)
      const goal = at(r.map, r.map.terrain!.slideGoal!)
      for (let n = 0; n < 200 && !r.f.gliding; n++) r.step(0, 1)
      r.rest()
      // Breadth first over the pushes, then push them.
      const from = new Map<number, [number, readonly [number, number]]>()
      const q = [r.cell()]
      for (let n = 0; n < q.length && !from.has(goal); n++) for (const w of WAYS) {
        const to = slideFrom(r.map, q[n]!, w[0], w[1])
        if (to.to === q[n] || from.has(to.to) || to.to === q[0]) continue
        from.set(to.to, [q[n]!, w])
        if (!to.out) q.push(to.to)
      }
      const ways: Array<readonly [number, number]> = []
      for (let k = goal; k !== q[0];) { const [a, w] = from.get(k)!; ways.unshift(w); k = a }
      expect(ways).toHaveLength(6)
      for (const w of ways) {
        for (let n = 0; n < 30 && !r.f.gliding; n++) r.step(w[0], w[1])
        r.rest()
      }
      expect(r.cell(), `seed ${s}`).toBe(goal)
      expect(r.f.solved).toBe(true)
      for (let n = 0; n < 150; n++) r.step(0, -1)
      const ledge = r.map.terrain!.floor[goal - 2 * r.map.w]!
      expect(r.p.y, `seed ${s}: up on the far ledge`).toBeCloseTo(ledge, 1)
    }
  })

  it('a block stops a shot at its height and lets one over it by', () => {
    const r = rig(0)
    const b = r.map.terrain!.slideBlocks![0]!
    const y = r.map.terrain!.floor[b.j * r.map.w + b.i]!
    expect(r.f.shotHits(cellCenter(b.i), y + 0.6, cellCenter(b.j), 0.1, 0)).toBe(true)
    expect(r.f.shotHits(cellCenter(b.i), y + 1.6, cellCenter(b.j), 0.1, 0)).toBe(false)
  })

  it('a save keeps that it was solved', () => {
    const r = rig(0)
    r.f.solved = true
    const s = r.f.save()
    r.f.solved = false
    r.f.restore(s)
    expect(r.f.solved).toBe(true)
  })
})
