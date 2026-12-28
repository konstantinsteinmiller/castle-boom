// @vitest-environment jsdom
// Flux's own Shade (#251), right behind the Fortress's Beach: how the player
// fights is recorded (`playStyle.ts`), and the Shade fights by the record: his
// distance, his shots, his side, his slides and blocks; playing better than the
// record takes its nerve. In the real mission: it holds the way out, warns of
// every attack, never leaves its hall and never stands stuck.
import { beforeAll, describe, expect, it, vi } from 'vitest'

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
import { storyQuest } from '@/game/data/quests'
import { SECTOR_BY_ID } from '@/game/data/regions'
import { createInput, consumeEdges, type Input } from '@/game/engine/input'
import { hud } from '@/game/state/hud'
import { groundAt } from '@/game/world/nav'
import { CELL, type Room } from '@/game/world/levelGen'
import { PlayStyle, STYLE_BEAT, STYLE_IDS, STYLE_START } from '@/game/sim/playStyle'
import { ANSWERS, answers, choose, edgeOf, type MirrorMem, type Record0 } from '@/game/sim/miniBoss/mirrorShade'
import type { Enemy } from '@/game/sim/world'

const ctx: unknown = new Proxy(function () {}, {
  get: (_t, k) => (k === 'width' || k === 'height' ? 1 : k === 'data' ? new Uint8ClampedArray(4 * 256 * 256) : k === Symbol.toPrimitive ? () => 0 : ctx),
  set: () => true, apply: () => ctx
})
;(globalThis as unknown as { Path2D: unknown }).Path2D = class { constructor() { return ctx as object } }
;(HTMLCanvasElement.prototype as unknown as { getContext: () => unknown }).getContext = () => ctx

describe('the record of how he fights', () => {
  it('follows his habits, and comes back from the save', () => {
    const s = new PlayStyle()
    expect(s.is).toEqual(STYLE_START)
    // Far off, always round to the right, charged shots, slides
    for (let t = 0; t < STYLE_BEAT * 40; t += 0.1) s.fought(0.1, 12, 4)
    for (let k = 0; k < 60; k++) { s.shot(true); s.defended(true) }
    expect(s.is.dist).toBeGreaterThan(11)
    expect(s.is.side).toBeGreaterThan(0.9)
    expect(s.is.strafe).toBeGreaterThan(0.9)
    expect(s.is.turns).toBeLessThan(0.1)
    expect(s.is.charged).toBeGreaterThan(0.9)
    expect(s.is.slide).toBeGreaterThan(0.9)
    const back = new PlayStyle(JSON.parse(JSON.stringify(s.save())))
    for (const id of STYLE_IDS) expect(back.is[id]).toBeCloseTo(s.is[id], 1)
  })

  it('a broken save is a stranger\'s', () => {
    for (const bad of [undefined, null, 3, [1, 2], ['a', 1, 1, 1, 1, 1, 1], [NaN, 1, 1, 1, 1, 1, 1]]) expect(new PlayStyle(bad).is).toEqual(STYLE_START)
    expect(new PlayStyle([999, 9, 99, 9, 99, -9, 9]).is).toMatchObject({ dist: 16, charged: 1, side: -1 })
  })
})

describe('what it makes of it', () => {
  const rec = (defence: number, aim: number): Record0 => ({ style: { ...STYLE_START }, defence, aim, counts: { def: 0, n: 0, hit: 0, shots: 0 } })

  it('answers as many shots as he does, fewer once he is better than his record', () => {
    expect(answers({ me: rec(0, 0.5), edge: 0 })).toBeCloseTo(ANSWERS[0])
    expect(answers({ me: rec(1, 0.5), edge: 0 })).toBeCloseTo(ANSWERS[1])
    const me = rec(0.4, 0.5)
    // As before
    expect(edgeOf(me, { def: 4, n: 10, hit: 10, shots: 20 })).toBeCloseTo(0)
    // Better: eight attacks in ten dodged, most shots landed
    const e = edgeOf(me, { def: 8, n: 10, hit: 16, shots: 20 })
    expect(e).toBeGreaterThan(0.6)
    expect(answers({ me, edge: e })).toBeLessThan(answers({ me, edge: 0 }) * 0.4)
    // One lucky dodge is not much of a proof
    expect(edgeOf(me, { def: 1, n: 1, hit: 0, shots: 0 })).toBeLessThan(0.25)
  })

  it('shoots what he shoots', () => {
    const share = (charged: number, his: boolean[]): number => {
      const m = { me: { ...rec(0.5, 0.5), style: { ...STYLE_START, charged } }, his } as Pick<MirrorMem, 'me' | 'his'>
      let n = 0
      for (let k = 0; k < 4000; k++) if (choose(m) === 'charged') n++
      return n / 4000
    }
    expect(share(0, [])).toBeLessThan(0.2)
    expect(share(1, [])).toBeGreaterThan(0.7)
    expect(share(0.3, [true]) - share(0.3, [false])).toBeGreaterThan(0.4)
  })
})

describe('in the Fortress', () => {
  type Inside = Mission & { gateBosses: Array<{ foe: Enemy }>; takeHit: (...a: unknown[]) => unknown }
  let m: Inside
  let input: Input
  let e: Enemy
  let mem: MirrorMem
  let room: Room
  const STEP = 1 / 60
  const put = (x: number, z: number, vx = 0, vz = 0): void => {
    const p = m.player
    Object.assign(p, { x, z, px: x, pz: z, y: groundAt(m.map, x, z), vx, vz, vy: 0, ground: true })
    p.py = p.y
  }
  const tick = (): void => {
    m.combat.hp = m.combat.maxHp
    hud.phase = 'play'
    m.update(STEP, true)
    consumeEdges(input)
  }

  beforeAll(async () => {
    let a = 11
    Math.random = () => {
      a = (a + 0x6d2b79f5) >>> 0
      let t = Math.imul(a ^ (a >>> 15), a | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    input = createInput()
    m = (await Mission.create(setupFromQuest(storyQuest(SECTOR_BY_ID.fortress, 31, 0), null), input)) as unknown as Inside
    m.enter()
    e = m.gateBosses.map(g => g.foe).find(f => f.challenge?.spec.id === 'mirrorShade')!
    mem = e.challenge!.mem as MirrorMem
    room = m.map.rooms[e.room]!
  }, 60000)

  it('stands in the room right after the first, two gates in all', () => {
    expect(m.gateBosses).toHaveLength(2)
    expect(e.room).toBe(1)
    expect(m.map.doors.some(d => d.from === 0 && d.to === 1)).toBe(true)
    expect(e.offstage).toBe(true)
  })

  it('fights: both attacks, each announced, his distance, never out of its hall, never stuck', () => {
    const cx = (room.x0 + room.w / 2) * CELL
    const cz = (room.z0 + room.h / 2) * CELL
    put(cx - 4, cz - 4)
    tick()
    expect(e.offstage).toBe(false)
    const acts = new Map<string, number>()
    let tele = 0
    let still = 0
    let worst = 0
    let sum = 0
    let n = 0
    let was = ''
    for (let k = 0; k < 60 * 45; k++) {
      e.hp = e.maxHp
      // He walks a slow circle round the hall's middle
      const t = k * STEP * 0.5
      put(cx + Math.sin(t) * 5, cz + Math.cos(t) * 5, Math.cos(t) * 2.5, -Math.sin(t) * 2.5)
      const [x, z] = [e.x, e.z]
      tick()
      if (e.state === 'alert') continue
      if (e.state === 'tele') tele += STEP
      if (e.state === 'act' && was !== 'act') {
        expect(tele, `${e.attack} announced`).toBeGreaterThanOrEqual(0.6)
        acts.set(e.attack, (acts.get(e.attack) ?? 0) + 1)
      }
      if (e.state !== 'tele') tele = 0
      was = e.state
      expect(m.map.room[Math.floor(e.z / CELL) * m.map.w + Math.floor(e.x / CELL)]).toBe(e.room)
      if (e.state === 'engage') {
        still = Math.hypot(e.x - x, e.z - z) < 0.004 ? still + STEP : 0
        worst = Math.max(worst, still)
        sum += Math.hypot(e.x - m.player.x, e.z - m.player.z)
        n++
      }
    }
    expect(acts.get('burst')).toBeGreaterThan(3)
    expect(acts.get('charged')).toBeGreaterThan(1)
    expect(worst, 'longest it stood still').toBeLessThan(1.2)
    expect(Math.abs(sum / n - Math.max(3.5, mem.me.style.dist))).toBeLessThan(2.5)
  })

  it('goes to the side he goes to, a beat later', () => {
    const cx = (room.x0 + room.w / 2) * CELL
    const cz = (room.z0 + room.h / 2) * CELL
    for (const way of [1, -1]) {
      Object.assign(e, { x: cx, z: cz - 3, px: cx, pz: cz - 3, state: 'engage', st: 0, cd: 9 })
      mem.slideT = mem.guardT = 0
      const from = e.x
      for (let k = 0; k < 60; k++) {
        put(cx - way * 2 + way * 4.5 * k * STEP, cz + 4, way * 4.5, 0)
        tick()
      }
      expect((e.x - from) * way, `way ${way}`).toBeGreaterThan(0.8)
    }
  })
})
