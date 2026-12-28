// @vitest-environment jsdom
// The Crimson beside Flux (#236, #237, #238), in the real missions, headless.
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/game/audio/sfx', () => ({ sfx: () => {} }))
vi.mock('@/use/useAds', () => ({ showMidgameAd: async () => {} }))
vi.mock('@/use/useAdGate', () => ({ canShowInterstitial: () => false, markInterstitialShown: () => {} }))
vi.mock('@/use/useCrazyGames', () => ({ triggerHappytime: () => {} }))
vi.mock('@/game/engine/app', () => ({ app: { setMode: () => {}, setWanted: () => {} } }))
vi.mock('@/game/engine/renderer', async (orig) => {
  const f: unknown = new Proxy(function () {}, {
    get: (_t, k) => (k === Symbol.toPrimitive ? () => 1 : k === 'then' ? undefined : f), apply: () => f, set: () => true
  })
  return { ...(await orig<object>()), getRenderer: () => f, hasRenderer: () => false }
})
vi.mock('@/game/flow', async (orig) => ({ ...(await orig<typeof import('@/game/flow')>()), finishMission: async () => {}, retryFromSnapshot: async () => {} }))
vi.mock('@/game/state/profile', async (orig) => ({ ...(await orig<typeof import('@/game/state/profile')>()), writeSnapshot: () => {}, saveProfile: () => {} }))

import { Mission, setupFromQuest } from '@/game/sim/mission'
import { storyQuest, tutorialQuest } from '@/game/data/quests'
import { createMiniBoss } from '@/game/sim/miniBosses'
import { miniBossFor } from '@/game/sim/miniBoss/registry'
import { SECTOR_BY_ID } from '@/game/data/regions'
import { createInput, consumeEdges } from '@/game/engine/input'
import { profile } from '@/game/state/profile'
import { cellCenter } from '@/game/world/levelGen'
import { groundAt, hasLineOfSight } from '@/game/world/nav'
import { terrainBetween } from '@/game/sim/leap'
import type { Enemy } from '@/game/sim/world'
import { SHOW_BLOCKS, SHOW_LAST, MIRROR_SHARE, TWINS_SHARE, DISTRACT } from '@/game/sim/crimsonRooms'
import { ENEMIES } from '@/game/data/enemies'

const ctx: unknown = new Proxy(function () {}, {
  get: (_t, k) => (k === 'width' || k === 'height' ? 1 : k === 'data' ? new Uint8ClampedArray(4 * 256 * 256) : k === Symbol.toPrimitive ? () => 0 : ctx),
  set: () => true,
  apply: () => ctx
})
;(globalThis as unknown as { Path2D: unknown }).Path2D = class { constructor() { return ctx as object } }
;(HTMLCanvasElement.prototype as unknown as { getContext: () => unknown }).getContext = () => ctx

const STEP = 1 / 60
const seedRandom = (seed: number): void => {
  let a = seed >>> 0
  Math.random = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), a | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Rig {
  m: Mission
  input: ReturnType<typeof createInput>
  tick(s: number, each?: () => void): void
  put(x: number, z: number): void
  hits: Array<{ e: Enemy | null; got: string; kind: string; attack: string }>
}

const open = async (sector: 'blaze' | 'fortress' | 'tutorial', seed: number): Promise<Rig> => {
  seedRandom(seed)
  const s = SECTOR_BY_ID[sector === 'tutorial' ? 'scrapyard' : sector]
  profile.level = s.levels[0]
  const input = createInput()
  const m = await Mission.create(setupFromQuest(sector === 'tutorial' ? tutorialQuest(seed) : storyQuest(s, profile.level, seed), null), input)
  // The fight's own dice, whatever building the level drew (three.js rolls some
  // for every object: a lighter wall was another fight, 2026-12-26)
  seedRandom(seed)
  m.enter()
  const hits: Rig['hits'] = []
  const hit = m.hitPlayer.bind(m)
  m.hitPlayer = (e, dmg, o) => {
    const got = hit(e, dmg, o)
    hits.push({ e, got, kind: o.kind, attack: e?.attack ?? '' })
    m.combat.hp = m.combat.maxHp
    return got
  }
  let first = true
  const tick = (sec: number, each?: () => void): void => {
    for (let t = 0; t < sec; t += STEP) { each?.(); m.update(STEP, first); consumeEdges(input) }
  }
  first = true
  // In play
  tick(6)
  return {
    m, tick, hits, input,
    put: (x, z) => {
      const p = m.player
      p.x = p.px = x
      p.z = p.pz = z
      p.y = p.py = groundAt(m.map, x, z)
      p.vx = p.vz = 0
    }
  }
}

// (Every fight begins with a stranger's skill, not with what the test before it left)
beforeEach(() => { vi.restoreAllMocks(); profile.world.skill = undefined; vi.stubEnv('VITE_APP_FIGHT_SHOW_OFF', 'true') })

describe('the Steel Hound\'s room (#237)', () => {
  it('Crimson drops in, gives back what Flux deals, and the hound leaps up after Flux', async () => {
    const { m, tick, put, hits, input } = await open('blaze', 3)
    const ch = m.map.challenge!
    const room = m.map.rooms[ch.room]!
    const e = m.challenge!.foe
    expect(m.crimson?.kind).toBe('mirror')
    const he = m.crimson!.he
    // Nobody before the fight
    expect(he.here).toBe(false)
    const cz = cellCenter(room.z0 + 2)
    const near = (i: number): [number, number] => [cellCenter(room.x0 + i), cz]
    put(...near(1))
    tick(1)
    expect(m.challenge!.state).toBe('fight')
    tick(3)
    expect(he.here).toBe(true)

    // Flux deals: he deals the same, late by a move or two
    e.maxHp = e.hp = 1e6
    tick(0.1)
    let flux = 0
    let t = 0
    tick(24, () => {
      t += STEP
      put(...near(1))
      if (Math.floor(t / 0.5) > Math.floor((t - STEP) / 0.5) && e.state !== 'dead') {
        const was = e.hp
        m.system.damageEnemy(e, 400, { crit: false, charge: 0, fromX: m.player.x, fromZ: m.player.z, x: e.x, y: 1, z: e.z, color: '#fff' })
        flux += was - e.hp
      }
    })
    tick(4)
    const his = 1e6 - e.hp - flux
    expect(his / flux).toBeGreaterThan(MIRROR_SHARE * 0.8)
    expect(his / flux).toBeLessThan(MIRROR_SHARE * 1.12)

    // Up on each platform: it is after him, and bites. (Most often in a second; a lunge under
    // way it ends first, and from over 15 m it runs nearer: 40 leaps over 20 seeds, 2026-12-27,
    // a third of them later than two seconds, every one in under four, every bite in under 4.2)
    const tops = he.perches.filter(p => p.top)
    expect(tops).toHaveLength(4)
    const base = he.perches.find(p => !p.top)!.y
    for (const at of [tops[0]!, tops[2]!]) {
      put(...near(4))
      tick(4, () => put(...near(4)))
      hits.length = 0
      let up = -1
      const from = e.floor
      let bit = -1
      t = 0
      tick(6, () => {
        t += STEP
        put(at.x, at.z)
        if (up < 0 && e.leap && e.leap.y1 > base + 1) up = t
        if (bit < 0 && hits.some(h => h.attack === 'pounce' && h.got === 'hit')) bit = t
      })
      expect(up, `from ${from}`).toBeGreaterThan(0)
      expect(up).toBeLessThan(4)
      expect(bit).toBeGreaterThan(0)
      expect(bit).toBeLessThan(4.5)
    }
    // Down again: it comes after him
    // Behind a held shield a quarter of it gets through; slid out from under, none; parried, it falls stunned
    const at = tops[0]!
    const took = (how: 'block' | 'slide' | 'parry'): string[] => {
      hits.length = 0
      // Until a pounce came and is over: which attack he picks is dice, and nine
      // seconds of breath and lunges said nothing about the parry (2026-12-27)
      const pounced = (): boolean => hits.some(h => h.attack === 'pounce') && !e.leap
      for (let s = 0; s < 60 && !pounced(); s++) tick(1, () => {
        put(at.x, at.z)
        m.player.yaw = Math.atan2(-(e.x - at.x), -(e.z - at.z))
        const u = e.leap && e.attack === 'pounce' ? e.leap.t / e.leap.dur : 0
        const held = how === 'block' || (how === 'parry' && u > 0.5) // from close by he bites on the way, not only as he lands
        if (held && !input.blockHeld) input.blockPressed = true
        input.blockHeld = held
        if (how === 'slide' && u > 0.2) { m.combat.iframes = 0.2; m.combat.slideT = 0.2 }
        m.combat.power = m.combat.maxPower
        m.combat.guardBroken = 0
      })
      input.blockHeld = false
      return hits.filter(h => h.attack === 'pounce').map(h => h.got)
    }
    const b = took('block')
    const sl = took('slide')
    const pa = took('parry')
    expect(b.length).toBeGreaterThan(0)
    expect(new Set(b).has('hit')).toBe(false)
    expect(sl.length).toBeGreaterThan(0)
    expect(sl.includes('hit')).toBe(false)
    expect(pa.includes('parry')).toBe(true)
    let low = -1
    t = 0
    tick(6, () => { t += STEP; put(...near(4)); if (low < 0 && Math.abs((e.floor ?? 0) - base) < 0.1 && !e.leap) low = t })
    expect(low).toBeGreaterThan(0)
    // He never brings it down himself
    e.hp = 5
    tick(3, () => { he.owed = 50 })
    expect(e.hp).toBeGreaterThan(0)
  }, 60000)
})

describe('the Twin hall (#238)', () => {
  it('Crimson does three quarters of Flux\'s damage; the Masters leap after Flux and turn on Crimson for a while', async () => {
    const { m, tick, put, hits } = await open('fortress', 2)
    // The Masters as built: the Flux here never dodges, and they would slow down for him
    m.foresight = undefined
    const run = m.crimson!
    expect(run.kind).toBe('twins')
    const he = run.he
    const [a, b] = run.foes as [Enemy, Enemy]
    expect(new Set([a.echoOf, b.echoOf])).toEqual(new Set(['blazeMaster', 'frostMaster']))
    // Half as much health again as the first draft (480), at their own size
    expect(ENEMIES.echo.hp).toBe(480 * 1.25 * 1.2)
    expect(a.root.scale.x).toBe(1)
    const room = m.map.rooms[a.room]!
    const mid: [number, number] = [cellCenter(room.x0 + 4), cellCenter(room.z0 + 4)]
    const base = groundAt(m.map, ...mid)
    put(...mid)
    tick(4, () => put(...mid))
    expect(he.here).toBe(true)

    for (const e of [a, b]) e.maxHp = e.hp = 1e6
    tick(0.1)
    let flux = 0
    let t = 0
    let turned = 0
    let longest = 0
    let span = 0
    tick(40, () => {
      t += STEP
      put(...mid)
      const prey = [a, b].filter(e => e.prey)
      expect(prey.length).toBeLessThan(2)
      if (prey.length) { if (!span) turned++; span += STEP; longest = Math.max(longest, span) } else span = 0
      if (Math.floor(t / 0.5) > Math.floor((t - STEP) / 0.5)) {
        const e = Math.floor(t / 10) % 2 ? a : b
        const was = e.hp
        m.system.damageEnemy(e, 400, { crit: false, charge: 0, fromX: m.player.x, fromZ: m.player.z, x: e.x, y: 1, z: e.z, color: '#fff' })
        flux += was - e.hp
      }
    })
    tick(5, () => put(...mid))
    const his = 2e6 - a.hp - b.hp - flux
    expect(his / flux).toBeGreaterThan(TWINS_SHARE * 0.85)
    // (Ten seeds, 2026-12-26: 0.75 to 0.87, never under; what is in the air at the end adds up)
    expect(his / flux).toBeLessThan(TWINS_SHARE * 1.2)
    expect(turned).toBeGreaterThan(1)
    expect(longest).toBeLessThan(DISTRACT + 0.3)

    // Up on each platform one of them is after him in two seconds, down again too
    const tops = he.perches.filter(q => q.top && q.y > base + 2)
    expect(tops.length).toBe(6)
    for (const at of [tops[0]!, tops[2]!, tops[5]!]) {
      put(...mid)
      tick(6, () => put(...mid))
      hits.length = 0
      let up = -1
      let by = -1
      t = 0
      tick(5, () => {
        t += STEP
        put(at.x, at.z)
        if (up < 0 && [a, b].some(e => e.leap && e.leap.y1 > base + 1)) up = t
        if (by < 0 && hits.some(h => h.kind === 'aoe')) by = t
      })
      expect(up).toBeGreaterThan(0)
      expect(up).toBeLessThan(2)
      expect(by).toBeGreaterThan(0)
      let low = -1
      t = 0
      tick(6, () => { t += STEP; put(...mid); if (low < 0 && [a, b].every(e => !e.leap && Math.abs((e.floor ?? 0) - base) < 0.1)) low = t })
      expect(low).toBeGreaterThan(0)
    }
    // Run off to a corner: neither is left behind
    const far: [number, number] = [cellCenter(room.x0), cellCenter(room.z0 + 8)]
    put(...far)
    // (36 runs, 2026-12-28: each within 10 m of him after 0.1 to 12.5 s, the slow ones busy with Crimson on the way)
    const near = [a, b].map(() => Infinity)
    tick(18, () => { put(...far); [a, b].forEach((e, n) => { near[n] = Math.min(near[n]!, Math.hypot(e.x - far[0], e.z - far[1])) }) })
    for (const d of near) expect(d).toBeLessThan(10)
  }, 90000)
})

describe('the duel in the tutorial\'s round hall (#236)', () => {
  it.each([1, 2, 3, 4, 5, 6])('won 20 to 25 s after Flux comes in, with three perfect blocks, all of it in sight of the door (seed %i)', async seed => {
    const { m, tick, put } = await open('tutorial', seed)
    const run = m.crimson!
    expect(run.kind).toBe('show')
    const he = run.he
    const e = run.foes[0]!
    const door: [number, number] = [16.7 * 3, cellCenter(4)]
    // From the corridor's far side: on already
    put(14 * 3 + 1, cellCenter(4))
    tick(5, () => put(14 * 3 + 1, cellCenter(4)))
    expect(e.state).not.toBe('idle')
    expect(e.hp).toBeGreaterThan(e.maxHp * 0.9)
    put(...door)
    let t = 0
    let hid = 0
    let n = 0
    let dead = -1
    const spots = new Set<string>()
    let was = 0
    let up = -1
    const raised: number[] = []
    tick(32, () => {
      t += STEP
      put(...door)
      if (dead < 0 && e.state === 'dead') dead = t
      if (dead < 0) {
        // How long the shield was up when the ball met it
        const on = he.guarding
        if (on && up < 0) up = t
        if (!on) up = -1
        if (he.parries > was) { was = he.parries; raised.push(t - up) }
      }
      if (dead >= 0) return
      n++
      if (he.mode === 'stand') spots.add(`${Math.round(he.x)},${Math.round(he.z)}`)
      for (const o of [{ x: e.x, y: (e.floor ?? 0) + e.y, z: e.z }, { x: he.x, y: he.y, z: he.z }]) {
        if (!hasLineOfSight(m.nav, ...door, o.x, o.z) || terrainBetween(m, door[0], 0.7, door[1], o.x, o.y + 0.7, o.z)) hid++
      }
    })
    // (24 duels: 19.9 to 25.3 and one of 27.5, Flux only looking on)
    expect(dead).toBeGreaterThan(18.5)
    expect(dead).toBeLessThan(29)
    // The lesson: three fireballs, each met at the last moment
    expect(he.parries).toBe(SHOW_BLOCKS.length)
    expect(raised.length).toBe(3)
    for (const r of raised) expect(r).toBeLessThan(0.75)
    expect(hid / n).toBeLessThan(0.04)
    expect(run.over).toBe(true)
    // He leaps about for it, he does not shoot it down from one spot (5 to 8 in six duels)
    expect(spots.size).toBeGreaterThanOrEqual(5)
    // He is gone, the Hardhat is up, the door waits on it alone
    tick(6, () => put(...door))
    expect(he.here).toBe(false)
    const hat = m.enemies.find(o => o.room === e.room && o.kind === 'hardhat')!
    expect(hat.hold).toBe(false)
  }, 60000)

  it('the Crimson fights on until it is down, however long that takes, and no blow of his is more than a fifth of it', async () => {
    const { m, tick, put } = await open('tutorial', 3)
    const run = m.crimson!
    const e = run.foes[0]!
    put(16.7 * 3, cellCenter(4))
    let was = e.hp
    let most = 0
    const see = (): void => { put(16.7 * 3, cellCenter(4)); most = Math.max(most, was - e.hp); was = e.hp }
    // It will not go down: he neither gives up nor makes an end of it
    tick(24, () => { see(); if (e.hp < e.maxHp * 0.6) was = e.hp = e.maxHp * 0.6 })
    expect(e.state).not.toBe('dead')
    expect(run.over).toBe(false)
    expect(run.he.finish).toBe(false)
    let dead = -1
    let t = 0
    tick(24, () => { t += STEP; see(); if (dead < 0 && e.state === 'dead') dead = t })
    see()
    expect(dead).toBeGreaterThan(0)
    expect(most / e.maxHp).toBeLessThanOrEqual(SHOW_LAST + 0.001)
    m.dispose()
  }, 60000)

  it('every hit of Flux comes on top of the Crimson\'s and brings the end nearer', async () => {
    const duel = async (seed: number, shoots: boolean): Promise<{ his: number; dead: number }> => {
      const { m, tick, put } = await open('tutorial', seed)
      const e = m.crimson!.foes[0]!
      put(16.7 * 3, cellCenter(4))
      let t = 0
      let dead = -1
      let mine = 0
      let next = 1
      tick(26, () => {
        t += STEP
        put(16.7 * 3, cellCenter(4))
        if (shoots && t >= next && e.state !== 'dead') {
          next += 1
          const was = e.hp
          m.system.damageEnemy(e, 60, { crit: false, charge: 2, fromX: m.player.x, fromZ: m.player.z, x: e.x, y: 1, z: e.z, color: '#fff' })
          mine += was - Math.max(0, e.hp)
        }
        if (dead < 0 && e.state === 'dead') dead = t
      })
      const max = e.maxHp
      m.dispose()
      expect(dead).toBeGreaterThan(0)
      return { his: (max - mine) / max, dead }
    }
    let sooner = 0
    for (const seed of [1, 2, 3]) {
      const on = await duel(seed, true)
      sooner += (await duel(seed, false)).dead - on.dead
      expect(on.his).toBeLessThan(0.72)
    }
    expect(sooner / 3).toBeGreaterThan(1)
  }, 60000)

  it('Flux\'s hits do all of theirs; camped on a platform he is still hunted, and it still ends', async () => {
    // (Whom it turns on is dice: 24 seeds on 2026-12-27, two or three of them never
    // turned on him, with the old pauses and the shorter ones alike. So: four duels.)
    let hunted = 0
    let quick = 0
    for (const seed of [5, 6, 7, 8]) {
      const { m, tick, put } = await open('tutorial', seed)
      const run = m.crimson!
      const e = run.foes[0]!
      put(16.7 * 3, cellCenter(4))
      tick(1)
      expect(e.def.armor).toBe(1)
      expect(e.maxHp / createMiniBoss(miniBossFor('blaze')!, m.setup.enemyLevel, 0, 0, m.map.rooms[e.room]!).maxHp).toBeCloseTo(1.3, 1)
      const at = run.he.perches.filter(q => q.top)[0]!
      let dead = -1
      let t = 0
      let eyed = 0
      tick(30, () => { t += STEP; put(at.x, at.z); if (dead < 0 && e.state === 'dead') dead = t; if (dead < 0 && !e.prey) eyed++ })
      expect(dead).toBeGreaterThan(13)
      // (20.4 to 26 s since he shows three blocks, 2026-12-28)
      if (dead < 27) quick++
      if (eyed > 30) hunted++
      m.dispose()
    }
    expect(quick).toBeGreaterThanOrEqual(3)
    expect(hunted).toBeGreaterThanOrEqual(2)
  }, 60000)
})
