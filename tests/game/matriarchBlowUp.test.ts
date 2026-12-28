// @vitest-environment jsdom
// The Puffer Matriarch's second half (#253): under two thirds of her health
// she blows up once, to more than twice her size, and from then on lets her
// spines go all round her: little each, much to whoever stands in all of it,
// none behind the cover pillar; huge, she still bounces round that pillar.

import { describe, expect, it, vi } from 'vitest'

vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})
import { generateStage } from '@/game/world/stages'
import { cellCenter, CELL } from '@/game/world/levelGen'
import { createNav } from '@/game/world/nav'
import { createMiniBoss, startMiniBoss, updateMiniBoss, syncMiniBoss } from '@/game/sim/miniBosses'
import type { MiniBossSpec } from '@/game/sim/miniBoss/types'
import {
  PUFFER_MATRIARCH, BLOW_AT, BLOW_R, BLOW_SIZE, SPIKE_DMG, SPIKE_EVERY, SPIKE_REACH, SPIKE_T, SPIKE_TELE, beginPuffer, type PufferMem
} from '@/game/sim/miniBoss/pufferMatriarch'
import { toPillar } from '@/game/sim/miniBoss/kit'
import type { Enemy, World } from '@/game/sim/world'
import { mulberry32 } from '@/game/world/rng'

interface Hit { t: number; attack: string; state: string; dmg: number; blockable: boolean; quick?: number }

/** Her own room in the Locks; `at`: where Flux stands, tick by tick. */
const arena = (seed: number, at: (t: number, e: Enemy, post: { x: number; z: number; r: number }) => [number, number], each?: (e: Enemy, m: PufferMem, t: number) => void) => {
  const map = generateStage('tide', 1)
  const ch = map.challenge!
  const room = map.rooms[ch.room]!
  const post = map.pillars.find(p => p.x > room.x0 * CELL && p.x < (room.x0 + room.w) * CELL && p.z > room.z0 * CELL && p.z < (room.z0 + room.h) * CELL)!
  const e = createMiniBoss(PUFFER_MATRIARCH as unknown as MiniBossSpec, 8, cellCenter(ch.at[0]), cellCenter(ch.at[1]), room)
  const hits: Hit[] = []
  const marks: Array<{ t: number; x: number; z: number; r: number; dur: number; hold: number }> = []
  const stub = () => {}
  const w = {
    map, nav: createNav(map), time: 0, player: { x: e.x + 5, z: e.z, yaw: 0, pitch: 0 }, combat: {}, enemies: [e],
    fx: { emit: stub, sparks: stub, orbBurst: stub, flash: stub, riseRing: stub },
    markers: { spawn: (x: number, z: number, r: number, dur: number, _o: unknown, _c: unknown, o?: { hold?: number }) => marks.push({ t: w.time, x, z, r, dur, hold: o?.hold ?? 0 }), aim: stub, keep: stub, cancelIf: stub },
    shocks: { spawn: stub, spawnLinear: stub }, shake: stub, lobShell: stub, sfx: stub, pull: stub,
    hitPlayer: (_s: Enemy | null, dmg: number, h: { blockable: boolean; quick?: number }) => { hits.push({ t: w.time, attack: e.attack, state: e.state, dmg, blockable: h.blockable, quick: h.quick }); return 'hit' }
  } as unknown as World
  const dice = vi.spyOn(Math, 'random').mockImplementation(mulberry32(seed))
  startMiniBoss(e)
  const m = () => e.challenge!.mem as PufferMem
  const run = (secs: number, on?: () => boolean): void => {
    for (let k = 0; k < secs * 60; k++) {
      w.time += 1 / 60
      ;[w.player.x, w.player.z] = at(w.time, e, post)
      updateMiniBoss(w, e, 1 / 60)
      syncMiniBoss(e, 1, w.time)
      each?.(e, m(), w.time)
      if (on?.()) return
    }
  }
  return { w, e, m, room, post, hits, marks, run, done: () => dice.mockRestore() }
}

describe('the Puffer Matriarch blown up', () => {
  it.each([1, 2, 3])('blows up once under two thirds of her health, nothing stops it, and lets her spines go right after (seed %d)', (seed) => {
    const acts: string[] = []
    let was = ''
    let steady = 0
    const a = arena(seed, (t, e) => [e.x + Math.cos(t * 0.6) * 5, e.z + Math.sin(t * 0.6) * 5], (e, m) => {
      if (e.state === 'act' && was !== 'act') acts.push(e.attack)
      was = e.state
      if (e.attack === 'blowUp' && (e.state === 'tele' || e.state === 'act')) steady += PUFFER_MATRIARCH.behaviour.steady!(e, m) ? 0 : 1
    })
    a.run(12)
    expect(acts).not.toContain('blowUp')
    expect(acts).not.toContain('spikeRelease')
    const { radius, hitR, weak } = a.e.def as typeof PUFFER_MATRIARCH.def
    acts.length = 0
    a.e.hp = Math.floor(a.e.maxHp * BLOW_AT) - 1
    a.run(40)
    expect(acts.filter(x => x === 'blowUp').length).toBe(1)
    expect(steady).toBe(0)
    const k = acts.indexOf('blowUp')
    expect(acts[k + 1]).toBe('spikeRelease')
    expect(new Set(acts).size).toBeGreaterThanOrEqual(4)
    // 120 % larger, for Flux and for his shots too.
    expect(a.m().size).toBeCloseTo(BLOW_SIZE, 5)
    expect(BLOW_SIZE).toBeCloseTo(2.2, 5)
    expect(a.e.def.radius).toBeGreaterThan(radius * 1.9)
    expect(a.e.def.hitR).toBeCloseTo(hitR * BLOW_SIZE, 5)
    expect((a.e.def as typeof PUFFER_MATRIARCH.def).weak.fwd).toBeCloseTo(weak.fwd * BLOW_SIZE, 5)
    // (Nobody else's sheet)
    expect(PUFFER_MATRIARCH.def.radius).toBe(radius)
    expect(a.marks.some(x => x.r === BLOW_R)).toBe(true)
    a.done()
  })

  /** One release, Flux standing `at`. */
  const release = (at: Parameters<typeof arena>[1]) => {
    const a = arena(4, at)
    a.run(4, () => a.e.state === 'engage')
    a.e.hp = Math.floor(a.e.maxHp * BLOW_AT) - 1
    a.run(8, () => a.e.attack === 'spikeRelease' && a.e.state === 'tele')
    a.hits.length = 0
    a.run(8, () => a.e.state === 'recover')
    a.done()
    return a
  }

  it('her spines: two seconds of them, each a sting, together a hard blow; every one within the ring drawn first', () => {
    const a = release((t, e) => [e.x + 5.5, e.z + 1])
    const h = a.hits
    expect(h.length).toBeGreaterThanOrEqual(6)
    for (const x of h) {
      expect(x.attack).toBe('spikeRelease')
      expect(x.state).toBe('act')
      expect(x.blockable).toBe(true)
      expect(x.dmg).toBe(Math.round(a.e.dmg * SPIKE_DMG))
      expect(x.quick).toBeLessThanOrEqual(SPIKE_EVERY)
    }
    expect(h[h.length - 1]!.t - h[0]!.t).toBeGreaterThan(SPIKE_T * 0.7)
    // One stings less than any other blow of hers; all of them more than her bounce.
    expect(h[0]!.dmg).toBeLessThan(a.e.dmg * 0.3)
    expect(h.length * h[0]!.dmg).toBeGreaterThan(a.e.dmg * 1.3)
    const mark = a.marks.find(x => x.r === SPIKE_REACH)!
    expect(mark.dur).toBeGreaterThanOrEqual(SPIKE_TELE * 0.99)
    expect(mark.dur + mark.hold).toBeGreaterThanOrEqual(mark.dur + SPIKE_T)
    expect(a.m().spikes.length).toBe(0)
  })

  it('none of them reaches Flux behind the pillar, or past the ring', () => {
    const cover = release((_t, e, p) => {
      const d = Math.hypot(p.x - e.x, p.z - e.z)
      return [p.x + (p.x - e.x) / d * 1.5, p.z + (p.z - e.z) / d * 1.5]
    })
    expect(cover.hits.length).toBe(0)
    const far = release((_t, e) => [e.x + SPIKE_REACH + 1, e.z])
    expect(far.hits.length).toBe(0)
  })

  it('small or huge she never bounces through the pillar, and stands clear of it blown up', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      let near = Infinity
      let bounced = 0
      const a = arena(seed, (t, e, p) => (seed % 2 ? [p.x + 2, p.z - 1] : [e.x + Math.cos(t) * 5, e.z + Math.sin(t) * 5]), (e, m) => {
        const d = Math.hypot(e.x - a.post.x, e.z - a.post.z) - a.post.r
        if (e.state === 'act' && e.attack === 'bounce') { bounced++; near = Math.min(near, d / m.size) }
        if (m.big && e.state === 'engage') expect(d).toBeGreaterThan(e.def.radius - 0.2)
      })
      a.run(4, () => a.e.state === 'engage')
      if (seed > 3) a.e.hp = Math.floor(a.e.maxHp * BLOW_AT) - 1
      a.run(7)
      for (let k = 0; k < 4; k++) {
        a.run(8, () => a.e.state === 'engage')
        beginPuffer(a.w, a.e, a.m(), 'bounce', a.room)
        a.run(9, () => a.e.state === 'recover')
      }
      a.done()
      expect(bounced).toBeGreaterThan(60)
      expect(near, `seed ${seed}`).toBeGreaterThan(0.6)
    }
  })

  it('toPillar: a circle meets a post where its rim does, not behind it nor on the way out', () => {
    const map = { pillars: [{ x: 10, z: 0, r: 1 }] }
    expect(toPillar(map, 0, 0, 1, 0, 0.5).t).toBeCloseTo(8.5, 6)
    expect(toPillar(map, 0, 0, 1, 0, 0.5).nx).toBeCloseTo(-1, 6)
    expect(toPillar(map, 0, 0, -1, 0, 0.5).t).toBe(Infinity)
    expect(toPillar(map, 0, 3, 1, 0, 0.5).t).toBe(Infinity)
    expect(toPillar(map, 9.2, 0, 1, 0, 0.5).t).toBe(0)
    expect(toPillar(map, 9.2, 0, -1, 0, 0.5).t).toBe(Infinity)
  })
})
