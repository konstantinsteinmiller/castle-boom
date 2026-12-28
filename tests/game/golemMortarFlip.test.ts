// @vitest-environment jsdom
// The Lodestone Golem's two newer attacks (#253): the mortar (only getting out
// at once spares Flux most of it, and a pillar is no roof) and, from two
// thirds of its health, the flip that turns his walk round, the mortar right
// behind it.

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
  LODESTONE_GOLEM, FLIP_AT, FLIP_BLOCKED, FLIP_R, FLIP_T, FLIP_TELE, MORTAR_DMG, MORTAR_R, MORTAR_T, MORTAR_TELE, beginGolem, type GolemAttack, type LodeMem
} from '@/game/sim/miniBoss/lodestoneGolem'
import type { Enemy, World } from '@/game/sim/world'
import { PLAYER_R } from '@/game/sim/constants'
import { mulberry32 } from '@/game/world/rng'

type Answer = 'hit' | 'block' | 'parry' | 'miss'

const arena = (seed: number, answer: Answer = 'hit') => {
  const map = generateStage('magnet', 1)
  const ch = map.challenge!
  const room = map.rooms[ch.room]!
  const post = map.pillars.find(p => p.x > room.x0 * CELL && p.x < (room.x0 + room.w) * CELL && p.z > room.z0 * CELL && p.z < (room.z0 + room.h) * CELL)!
  const e = createMiniBoss(LODESTONE_GOLEM as unknown as MiniBossSpec, 8, cellCenter(ch.at[0]), cellCenter(ch.at[1]), room)
  const hits: Array<{ t: number; attack: string; state: string; dmg: number; blockable: boolean; lob?: boolean; quick?: number }> = []
  const marks: Array<{ t: number; x: number; z: number; r: number; dur: number; hold: number }> = []
  const flips: number[] = []
  const stub = () => {}
  const w = {
    map, nav: createNav(map), time: 0, player: { x: e.x + 6, z: e.z, yaw: 0, pitch: 0 }, combat: {}, enemies: [e],
    fx: { emit: stub, sparks: stub, orbBurst: stub, flash: stub, riseRing: stub },
    markers: { spawn: (x: number, z: number, r: number, dur: number, _o: unknown, _c: unknown, o?: { hold?: number }) => marks.push({ t: w.time, x, z, r, dur, hold: o?.hold ?? 0 }), aim: stub, keep: stub, cancelIf: stub },
    shocks: { spawn: stub, spawnLinear: stub }, shake: stub, lobShell: stub, sfx: stub, pull: stub, spawnRing: stub,
    invertPlayer: (s: number) => flips.push(s),
    hitPlayer: (_s: Enemy | null, dmg: number, h: { blockable: boolean; lob?: boolean; quick?: number }) => { hits.push({ t: w.time, attack: e.attack, state: e.state, dmg, blockable: h.blockable, lob: h.lob, quick: h.quick }); return answer }
  } as unknown as World
  const dice = vi.spyOn(Math, 'random').mockImplementation(mulberry32(seed))
  startMiniBoss(e)
  const run = (secs: number, on?: () => boolean, at?: (t: number) => [number, number]): void => {
    for (let k = 0; k < secs * 60; k++) {
      w.time += 1 / 60
      if (at) [w.player.x, w.player.z] = at(w.time)
      updateMiniBoss(w, e, 1 / 60)
      syncMiniBoss(e, 1, w.time)
      if (on?.()) return
    }
  }
  run(5, () => e.state === 'engage')
  const begin = (a: GolemAttack): void => beginGolem(w, e, e.challenge!.mem as LodeMem, a, room)
  return { w, e, room, post, hits, marks, flips, run, begin, m: e.challenge!.mem as LodeMem, done: () => dice.mockRestore() }
}

describe('the Lodestone Golem\'s mortar', () => {
  it('hurts whoever stays in it again and again, once at most who walks out at the warning, never outside its disc', () => {
    const stay = arena(1)
    stay.begin('mortar')
    const mark = stay.marks[0]!
    expect(mark.r).toBe(MORTAR_R)
    expect(mark.dur).toBeGreaterThanOrEqual((MORTAR_TELE + MORTAR_T) * 0.99)
    expect(mark.hold).toBe(MORTAR_T)
    stay.run(4, () => stay.e.state === 'recover')
    expect(stay.hits.length).toBe(5)
    for (const h of stay.hits) {
      expect([h.attack, h.state, h.blockable, h.lob]).toEqual(['mortar', 'act', false, true])
      expect(h.dmg).toBe(Math.round(stay.e.dmg * MORTAR_DMG))
      expect(h.quick).toBeLessThan(0.3)
    }
    expect(stay.m.falling.length).toBe(0)
    stay.done()

    // Half a second to see it, then out at a walk (4.7 m/s)
    const go = arena(1)
    go.begin('mortar')
    const { x, z } = go.m.target
    const t0 = go.w.time
    go.run(4, () => go.e.state === 'recover', t => [x + Math.max(0, t - t0 - 0.5) * 4.7, z])
    expect(go.hits.length).toBeLessThanOrEqual(2)
    go.done()

    const out = arena(1)
    out.begin('mortar')
    out.run(4, () => out.e.state === 'recover', () => [out.m.target.x, out.m.target.z + MORTAR_R + PLAYER_R + 0.1])
    expect(out.hits.length).toBe(0)
    out.done()
  })
})

describe('the Lodestone Golem\'s flip', () => {
  it.each([1, 2, 3])('comes only under two thirds of its health, and the mortar right behind it (seed %d)', (seed) => {
    const a = arena(seed)
    const acts: string[] = []
    let was = ''
    const log = (): boolean => {
      if (a.e.state === 'act' && was !== 'act') acts.push(a.e.attack)
      was = a.e.state
      return false
    }
    const at = (t: number): [number, number] => [a.e.x + Math.cos(t * 0.5) * 5, a.e.z + Math.sin(t * 0.5) * 5]
    a.run(35, log, at)
    expect(acts).not.toContain('flip')
    expect(acts).toContain('mortar')
    acts.length = 0
    a.e.hp = Math.floor(a.e.maxHp * FLIP_AT) - 1
    a.run(50, log, at)
    a.done()
    expect(acts).toContain('flip')
    acts.forEach((x, k) => { if (x === 'flip' && k + 1 < acts.length) expect(acts[k + 1]).toBe('mortar') })
    expect(new Set(acts).size).toBe(5)
  })

  it('turns his walk round for three seconds; a shield leaves a quarter of that, a parry or the pillar nothing', () => {
    const one = (answer: Answer, at?: (a: ReturnType<typeof arena>) => [number, number]) => {
      const a = arena(2, answer)
      const p = at?.(a)
      a.begin('flip')
      expect(a.e.teleRed).toBe(false)
      expect(a.e.teleDur).toBeGreaterThanOrEqual(FLIP_TELE * 0.99)
      expect(a.marks[0]!.r).toBe(FLIP_R)
      a.run(4, () => a.e.attack === 'mortar', p && (() => p))
      a.done()
      return a
    }
    expect(one('hit').flips).toEqual([FLIP_T])
    expect(one('block').flips).toEqual([FLIP_T * FLIP_BLOCKED])
    expect(one('parry').flips).toEqual([])
    expect(one('miss').flips).toEqual([])
    const hidden = one('hit', ({ e, post }) => {
      const d = Math.hypot(post.x - e.x, post.z - e.z)
      return [post.x + (post.x - e.x) / d * 1.4, post.z + (post.z - e.z) / d * 1.4]
    })
    expect(hidden.hits.length + hidden.flips.length).toBe(0)
  })
})
