// @vitest-environment jsdom
// The Hatchling (VITE_APP_DRAGON): how he grows, what fills him, his line and his fire in real battles, his egg, and what his models may weigh.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync, statSync } from 'node:fs'
import { Mesh, Texture, type BufferGeometry, type Vector3 } from 'three'
vi.mock('@/game/engine/renderer', async () => (await import('./headless')).fakeRenderer())
const bytes = (n: string): ArrayBuffer => { const b = readFileSync(`src/assets/models/dragon/${n}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer }
vi.mock('@/game/battle/dragon/nest', async (real) => {
  const nest = await real<typeof import('@/game/battle/dragon/nest')>(), { readDragon } = await import('@/game/battle/dragon/rig'), { readFigure } = await import('@/game/battle/rig')
  return {
    ...nest,
    loadNest: async (lean: boolean) => ({ fig: readDragon(bytes(lean ? 'dragon-lean.glb' : 'dragon.glb')), paint: { map: new Texture(), relief: null } }),
    loadEgg: async () => readFigure(bytes('egg.glb'))
  }
})
import { begin, fakeCanvas, playThrough } from './headless'
import { coplanarPairs } from '../game/coplanar'
import { hud } from '@/game/battle/hud'
import type { BattleMode } from '@/game/battle/mode'
import type { Hatchling, Hatching } from '@/game/battle/dragon/hatchling'
import { makeStack } from '@/game/battle/dragon/nest'
import { readDragon } from '@/game/battle/dragon/rig'
import { readFigure } from '@/game/battle/rig'
import type { Cell, Structure } from '@/game/battle/structure'
import { castlePlan } from '@/game/data/castles'
import { noLevels } from '@/game/data/upgrades'
import {
  ELDER, FOODS, GROWN, MEALS_KEPT, STAGES, breathAt, buildAt, chargeFor, comeBack, dayOf, dragonFrom, feed, hatch, heatAt, madeOf, noDragon, stageOf, wideAt, type DragonSave
} from '@/game/data/dragon'
import { mulberry32 } from '@/game/world/rng'

const beast = (step: number, meter = 0, ate: Partial<DragonSave['ate']> = {}) => ({ step, meter, ate: { ice: 0, iron: 0, gold: 0, ...ate } })
interface Inner { castle: Structure; dragon: Hatchling | null; egg: Hatching | null; embers: { c: Cell }[]; shooters: { hurt: number; out: boolean }[]; gone: boolean; win: () => void }
const inside = (m: BattleMode): Inner => m as unknown as Inner
const until = (m: BattleMode, f: () => boolean, most = 40): number => { let t = 0; while (t < most && !f()) { m.render(0, 1 / 30); t += 1 / 30 } return t }
const strength = (m: BattleMode): number => inside(m).castle.cells.reduce((n, c) => n + (c.state === 'stands' ? Math.max(0, c.hp) : 0), 0)
/** Calls him and draws one line over the middle of the castle. */
const burn = (m: BattleMode): void => {
  expect(m.callDragon()).toBe(true)
  for (let k = 0; k < 24; k++) m.render(0, 1 / 30)
  m.strokeFrom(-0.25, 0)
  for (let k = 1; k <= 20; k++) m.strokeTo(-0.25 + k * 0.025, 0.02 * Math.sin(k))
  m.strokeEnd()
}

beforeAll(() => { fakeCanvas() })
beforeEach(() => { vi.spyOn(Math, 'random').mockImplementation(mulberry32(11)) })
afterEach(() => { vi.restoreAllMocks(); fakeCanvas() })

describe('how he grows', () => {
  it('one step for each new day, never two at once; days missed cost nothing', () => {
    const s = noDragon()
    expect(comeBack(s, '2027-01-01')).toBe(false)
    hatch(s, '2027-01-01')
    expect(s.step).toBe(1)
    expect(comeBack(s, '2027-01-01')).toBe(false)
    expect(comeBack(s, '2027-01-02')).toBe(true)
    expect(comeBack(s, '2027-01-02')).toBe(false)
    expect(comeBack(s, '2027-03-20')).toBe(true)
    expect(s.step).toBe(3)
    // A clock set back brings nothing, and takes nothing
    expect(comeBack(s, '2026-12-31')).toBe(false)
    expect(s).toMatchObject({ step: 3, day: '2027-03-20' })
  })
  it('grown up on the seventh day, an elder on the twentieth, and that is all', () => {
    const s = noDragon(), d = new Date(2027, 0, 1), seen: string[] = []
    hatch(s, dayOf(d))
    for (let n = 1; n <= 30; n++) { if (stageOf(s.step) !== seen.at(-1)) seen.push(stageOf(s.step)); if (n === GROWN) expect(stageOf(s.step)).toBe('grown'); d.setDate(d.getDate() + 1); comeBack(s, dayOf(d)) }
    expect(s.step).toBe(ELDER)
    expect(seen).toEqual(STAGES.map(x => x.id))
  })
  it('hatches once', () => { const s = noDragon(); hatch(s, '2027-01-01'); comeBack(s, '2027-01-02'); hatch(s, '2027-01-03'); expect(s.step).toBe(2) })
  it('every step is bigger, reaches further and burns hotter than the one before', () => {
    for (let n = 2; n <= ELDER; n++) {
      expect(buildAt(n).size, `${n}`).toBeGreaterThan(buildAt(n - 1).size)
      expect(breathAt(n), `${n}`).toBeGreaterThan(breathAt(n - 1))
      expect(heatAt(n), `${n}`).toBeGreaterThan(heatAt(n - 1))
      expect(wideAt(n), `${n}`).toBeGreaterThan(wideAt(n - 1))
    }
    // Next to nothing at first
    expect(heatAt(1)).toBeLessThanOrEqual(0.1)
  })
  it('a broken save is made whole', () => {
    for (const v of [null, 7, 'x', [], { step: 'a', ate: 3 }, { step: -4, meter: NaN, meals: 1e9 }]) {
      const s = dragonFrom(v)
      expect(s.step).toBe(0)
      expect(s.meter).toBe(0)
      expect(s.meals).toBeLessThanOrEqual(MEALS_KEPT)
      expect(Object.keys(s.ate).sort()).toEqual([...FOODS].sort())
    }
    const good: DragonSave = { step: 9, day: '2027-02-03', meter: 0.4, ate: { ice: 1, iron: 2, gold: 3 }, meals: 2, seen: 8, told: 9 }
    expect(dragonFrom(JSON.parse(JSON.stringify(good)))).toEqual(good)
    expect(dragonFrom({ step: 99, meter: 5 })).toMatchObject({ step: ELDER, meter: 1 })
  })
  it('he eats what there is, and becomes what he ate most of', () => {
    const s = noDragon()
    s.meals = 1
    expect(feed(s, 'ice')).toBe(false)
    hatch(s, '2027-01-01')
    expect(feed(s, 'iron')).toBe(true)
    expect(feed(s, 'iron')).toBe(false)
    expect(madeOf(s)).toMatchObject({ food: 'iron' })
    expect(heatAt(7, beast(7, 0, { iron: 6 }))).toBeGreaterThan(heatAt(7))
    expect(wideAt(7, beast(7, 0, { ice: 6 }))).toBeGreaterThan(wideAt(7))
    expect(chargeFor(0.2, 0, 1, beast(7, 0, { gold: 6 }))).toBeGreaterThan(chargeFor(0.2, 0, 1))
  })
})

describe('what fills him', () => {
  it('great blows, and more for each one in a row; a scratch hardly counts', () => {
    expect(chargeFor(0, 0, 0)).toBe(0)
    expect(chargeFor(0.2, 0, 1)).toBeGreaterThan(6 * chargeFor(0.05, 0, 0))
    expect(chargeFor(0.2, 0, 3)).toBeGreaterThan(chargeFor(0.2, 0, 1))
    // Never full from one blow alone
    expect(chargeFor(0.3, 2, 1)).toBeLessThan(1)
  })
})

describe('in battle', () => {
  it('without him nothing is there: no dragon, no button, no egg, and his call does nothing', async () => {
    const { m } = await begin(castlePlan(1))
    until(m, () => hud.phase === 'aim')
    await new Promise(r => setTimeout(r, 0))
    expect(inside(m).dragon).toBeNull()
    expect(inside(m).egg).toBeNull()
    expect(hud).toMatchObject({ dragon: 0, meter: 0, drawing: false })
    expect(m.callDragon()).toBe(false)
    expect(hud.phase).toBe('aim')
    m.dispose()
  })

  it('he comes only when he is full, and only in our turn; a call too early is answered', async () => {
    const { m } = await begin(castlePlan(2), undefined, 'weak', beast(7, 0.5))
    const no = hud.dragonNoId
    m.fillMeter(1)
    expect(m.callDragon()).toBe(false)
    until(m, () => hud.phase === 'aim')
    hud.meter = 0.9
    expect(m.callDragon()).toBe(false)
    expect(hud.dragonNoId).toBe(no + 2)
    m.fillMeter(0.2)
    expect(hud.meter).toBe(1)
    expect(m.callDragon()).toBe(true)
    // Never mind: back to the gun, and he is still full
    for (let k = 0; k < 20; k++) m.render(0, 1 / 30)
    expect(hud).toMatchObject({ phase: 'dragon', drawing: true })
    m.callDragon()
    expect(hud).toMatchObject({ phase: 'aim', drawing: false, meter: 1 })
    m.dispose()
  })

  it.each([[1, 0], [7, 0], [20, 0], [20, 9]])('step %i (ice %i): he flies the line, it burns, the meter is spent, he comes home and it is our turn again', async (step, ice) => {
    const { m } = await begin(castlePlan(2), undefined, 'weak', beast(step, 1, { ice }))
    until(m, () => hud.phase === 'aim')
    m.render(0, 1)
    const before = strength(m), balls = hud.balls
    burn(m)
    expect(hud).toMatchObject({ drawing: false, meter: 0, combo: 0 })
    expect(inside(m).dragon!.stroke.length).toBeLessThanOrEqual(breathAt(step) + 0.01)
    let far = 0
    const at = (): Vector3 => inside(m).dragon!.rig.root.position
    const last = at().clone()
    const took = until(m, () => {
      // He never jumps from one place to another
      far = Math.max(far, at().distanceTo(last))
      last.copy(at())
      expect(Number.isFinite(last.x + last.y + last.z)).toBe(true)
      return hud.phase !== 'dragon'
    }, 30)
    expect(took).toBeLessThan(16)
    expect(far).toBeLessThan(3.2)
    expect(strength(m)).toBeLessThan(before)
    if (hud.phase === 'aim') {
      expect(hud.balls).toBe(balls)
      until(m, () => inside(m).dragon!.sits, 20)
      expect(inside(m).dragon!.sits).toBe(true)
    }
    m.dispose()
  })

  it('a hatchling only singes, an elder breaks walls', async () => {
    const lost: number[] = []
    for (const step of [1, 7, 20]) {
      const { m } = await begin(castlePlan(3), undefined, 'weak', beast(step, 1))
      until(m, () => hud.phase === 'aim')
      const before = strength(m)
      burn(m)
      until(m, () => hud.phase !== 'dragon', 30)
      lost.push(1 - strength(m) / before)
      m.dispose()
    }
    expect(lost[0]).toBeGreaterThan(0)
    expect(lost[0]).toBeLessThan(0.05)
    expect(lost[1]).toBeGreaterThan(lost[0]! * 3)
    expect(lost[2]).toBeGreaterThan(lost[1]! * 1.5)
  })

  it('a tap instead of a line is a line straight across', async () => {
    const { m } = await begin(castlePlan(2), undefined, 'weak', beast(7, 1))
    until(m, () => hud.phase === 'aim')
    m.callDragon()
    for (let k = 0; k < 20; k++) m.render(0, 1 / 30)
    m.strokeFrom(0, 0)
    m.strokeEnd()
    expect(inside(m).dragon!.stroke.length).toBeGreaterThan(8)
    expect(hud.drawing).toBe(false)
    m.dispose()
  })

  it('fire goes on for two turns and then is out', async () => {
    const { m, ended } = await begin(castlePlan(4), { ...noLevels(), walls: 25 }, 'weak', beast(7, 1))
    until(m, () => hud.phase === 'aim')
    burn(m)
    until(m, () => hud.phase === 'aim', 30)
    expect(inside(m).embers.length).toBeGreaterThan(0)
    for (let turn = 0; turn < 4 && !ended.length; turn++) {
      m.setAim(0.95, 0.95)
      m.render(0, 1)
      m.fire()
      until(m, () => hud.phase !== 'aim', 2)
      until(m, () => hud.phase === 'aim' || ended.length > 0, 60)
    }
    expect(inside(m).embers.length).toBe(0)
    m.dispose()
  })

  it('the castle comes down in the middle of his fire: he flies on, and the battle is won', async () => {
    const { m, ended } = await begin(castlePlan(2), undefined, 'weak', beast(20, 1))
    until(m, () => hud.phase === 'aim')
    burn(m)
    const full = strength(m)
    until(m, () => strength(m) < full, 20)
    inside(m).win()
    until(m, () => ended.length > 0, 60)
    expect(ended[0]!.won).toBe(true)
    m.dispose()
  })

  it('blows fill him, and the result tells how full he is', async () => {
    const { m, ended } = await begin(castlePlan(1), undefined, 'weak', beast(3))
    let most = 0
    playThrough(m, ended, { aim: () => m.setAim(0, 0), each: () => { most = Math.max(most, hud.meter) } })
    expect(ended).toHaveLength(1)
    expect(most).toBeGreaterThan(0.15)
    expect(ended[0]!.meter).toBeCloseTo(hud.meter)
    expect(ended[0]!.hatched).toBeUndefined()
    m.dispose()
  })

  it('the first castle that falls has the egg: he hatches, and the results come after', async () => {
    const { m, ended } = await begin(castlePlan(1), undefined, 'weak', beast(0))
    await vi.waitFor(() => { expect(inside(m).egg).toBeTruthy() }, 5000)
    until(m, () => hud.phase === 'aim')
    inside(m).win()
    expect(hud.hatching).toBe(false)
    const t = until(m, () => ended.length > 0, 60)
    // (No sign lies over him.)
    expect(hud.hatching).toBe(true)
    expect(ended[0]).toMatchObject({ won: true, hatched: true })
    expect(t).toBeGreaterThan(10)
    expect(t).toBeLessThan(25)
    m.dispose()
  })
  it('the egg scene can be tapped away, and he has hatched all the same', async () => {
    const { m, ended } = await begin(castlePlan(1), undefined, 'weak', beast(0))
    await vi.waitFor(() => { expect(inside(m).egg).toBeTruthy() }, 5000)
    until(m, () => hud.phase === 'aim')
    inside(m).win()
    until(m, () => inside(m).egg!.plays, 30)
    for (let k = 0; k < 30; k++) m.render(0, 1 / 30)
    m.fire()
    expect(until(m, () => ended.length > 0, 30)).toBeLessThan(4)
    expect(ended[0]!.hatched).toBe(true)
    m.dispose()
  })
  it('a lost battle leaves him well', async () => {
    const { m, ended } = await begin(castlePlan(6), undefined, 'weak', beast(5, 0.3))
    playThrough(m, ended, { aim: () => m.setAim(0.98, 0.98) })
    expect(ended[0]!.won).toBe(false)
    expect(ended[0]!.meter).toBeGreaterThanOrEqual(0.3)
    m.dispose()
  })
})

describe('what he weighs', () => {
  const tris = (...parts: BufferGeometry[]): number => parts.reduce((n, p) => n + p.index!.count / 3, 0)
  it('eight thousand triangles at most, half of that on weak devices, five thousand for the egg', () => {
    const full = tris(readDragon(bytes('dragon.glb')).geo), lean = tris(readDragon(bytes('dragon-lean.glb')).geo), egg = tris(...readFigure(bytes('egg.glb')).parts)
    expect(full).toBeGreaterThan(6000)
    expect(full).toBeLessThanOrEqual(8000)
    expect(lean).toBeGreaterThan(1500)
    expect(lean).toBeLessThanOrEqual(4000)
    expect(egg).toBeLessThanOrEqual(5000)
  })
  it('a weak device fetches less than a quarter of a megabyte for him', () => {
    const kb = (n: string): number => statSync(`src/assets/models/dragon/${n}`).size / 1024
    expect(kb('dragon-lean.glb') + kb('dragon-lean.webp')).toBeLessThan(250)
  })
  it('his rock has no two faces in one plane', () => {
    const s = makeStack('#8a8f9c', '#7fbf4a')
    expect(s).toBeInstanceOf(Mesh)
    expect(coplanarPairs([s.geometry])).toEqual([])
  })
})
