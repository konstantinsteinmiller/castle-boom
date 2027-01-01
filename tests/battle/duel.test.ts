// @vitest-environment jsdom
// Two players at one keyboard: turns, who may do what when, and what each round comes to.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('@/game/engine/renderer', async () => (await import('./headless')).fakeRenderer())
import { aimLikeAPlayer, duelWorlds, fakeCanvas } from './headless'
import { DuelMode } from '@/game/duel/mode'
import { DUEL_LEVELS, duelPlan } from '@/game/duel/plan'
import { DUEL_BALLS, DUEL_CASTLES, DUEL_CLOCK, DUEL_KEYS, canDuel, duel, twoPlayers, type Side } from '@/game/duel/state'
import { DEFAULT_BINDINGS } from '@/game/engine/keyBindings'
import { mostStops } from '@/game/battle/rules'
import { hud } from '@/game/battle/hud'
import { profile } from '@/game/state/profile'
import { mulberry32 } from '@/game/world/rng'

const DT = 1 / 30
let mode: DuelMode
const until = (done: () => boolean, most = 60): boolean => { for (let t = 0; !done() && t < most; t += DT) mode.render(0, DT); return done() }
const wait = (s: number): void => { for (let t = 0; t < s; t += DT) mode.render(0, DT) }
const key = (code: string, type = 'keydown'): void => { window.dispatchEvent(new KeyboardEvent(type, { code })) }
const begin = async (castle = 1, starts: Side = 0): Promise<DuelMode> => {
  Object.assign(duel, { castle, starts, wins: [0, 0] })
  mode = new DuelMode(await duelWorlds(castle))
  mode.resize(1280, 720)
  mode.enter()
  return mode
}
const aimed = (side: Side): boolean => until(() => hud.phase === 'aim' && duel.turn === side)

beforeEach(() => { fakeCanvas(); vi.spyOn(Math, 'random').mockImplementation(mulberry32(5)) })
afterEach(() => { mode?.dispose(); vi.restoreAllMocks() })

describe('the terms', () => {
  it('are the same for both, and no coin changes them', () => {
    for (let n = 1; n <= DUEL_CASTLES; n++) {
      const [a, b] = [duelPlan(n, 0), duelPlan(n, 1)]
      expect([a.heights, a.hp, a.girt, a.shooters.length]).toEqual([b.heights, b.hp, b.girt, b.shooters.length])
      expect(a.color).not.toBe(b.color)
    }
    expect(DUEL_LEVELS.balls).toBeGreaterThan(0)
  })
  it('the two halves of the keyboard share no key, and P still pauses', () => {
    const all = DUEL_KEYS.flatMap(k => [k.up, k.left, k.down, k.right, ...k.fire])
    expect(new Set(all).size).toBe(all.length)
    expect(all).not.toContain('KeyP')
    // (Blue's are the campaign's own.)
    expect(Object.values(DEFAULT_BINDINGS).flat()).toEqual(expect.arrayContaining(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space']))
  })
  it('is for computers only', () => {
    const was = twoPlayers.on
    twoPlayers.on = true
    expect(canDuel()).toBe(true)
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 5, configurable: true })
    expect(canDuel()).toBe(false)
    vi.unstubAllGlobals()
    Reflect.deleteProperty(navigator, 'maxTouchPoints')
    twoPlayers.on = was
  })
})

describe('a round', () => {
  it('goes back and forth: half a volley first, then whole ones, and each sees what the other has lost', async () => {
    await begin()
    expect(aimed(0)).toBe(true)
    expect([hud.ballsMax, duel.stopsMax]).toEqual([DUEL_BALLS / 2, mostStops(DUEL_BALLS / 2)])
    wait(0.6)
    key('Space')
    expect(hud.phase).toBe('volley')
    expect(aimed(1)).toBe(true)
    expect([hud.ballsMax, duel.stopsMax]).toEqual([DUEL_BALLS, mostStops(DUEL_BALLS)])
    expect(duel.hp[1]).toBeLessThan(1)
    expect(duel.hp[0]).toBe(1)
    const fort = mode.battle as unknown as { fortHp: number; fortMax: number }
    expect(fort.fortHp / fort.fortMax).toBeCloseTo(duel.hp[1], 5)
    wait(0.6)
    key('Enter')
    expect(aimed(0)).toBe(true)
    expect(hud.ballsMax).toBe(DUEL_BALLS)
    expect(duel.hp[0]).toBeLessThan(1)
  }, 30_000)

  it('each aims with their own keys, in their own turn', async () => {
    await begin()
    aimed(0)
    key('ArrowRight')
    expect(mode.battle.steer.x).toBe(0)
    key('KeyD')
    expect(mode.battle.steer.x).toBe(1)
    key('KeyD', 'keyup')
    expect(mode.battle.steer.x).toBe(0)
    wait(0.6)
    key('Enter')
    expect(hud.phase).toBe('aim')
  }, 30_000)

  it('the other one shoots balls down: in flight, as many as a quarter, never more', async () => {
    await begin(1, 1)
    aimed(1)
    // Nothing flies yet: refused, and nothing is lost by it
    key('Space')
    expect([duel.stops, duel.refusedId]).toEqual([1, 1])
    wait(0.6)
    key('Enter')
    let hits = 0
    for (let t = 0; t < 6 && hud.phase !== 'enemy'; t += 0.1) { const was = duel.stops; key('Space'); if (duel.stops < was) hits++; wait(0.1) }
    expect(hits).toBe(1)
    expect(duel.stops).toBe(0)
    const inner = (mode as unknown as { worlds: { balls: unknown[] }[] }).worlds
    expect(inner).toHaveLength(2)
    expect(hud.stopped).toBe(1)
  }, 30_000)

  it('the gun fires by itself when the time is up', async () => {
    await begin()
    aimed(0)
    wait(DUEL_CLOCK - 1)
    expect(hud.phase).toBe('aim')
    expect(duel.seconds).toBeLessThanOrEqual(2)
    wait(1.5)
    expect(hud.phase).not.toBe('aim')
  }, 30_000)

  it('ends when a castle falls: a win for one, nothing for the campaign', async () => {
    await begin()
    const before = JSON.stringify(profile)
    let won: Side | -1 = -1
    const aim = aimLikeAPlayer(2, mulberry32(3))
    mode.onRound = (s) => { won = s }
    expect(until(() => {
      if (hud.phase === 'aim') aim(mode.battle)
      if (hud.phase === 'aim' && duel.seconds < DUEL_CLOCK - 1) mode.press(duel.turn)
      return won >= 0
    }, 400)).toBe(true)
    expect(duel.winner).toBe(won)
    expect(duel.wins[won as Side]).toBe(1)
    expect(duel.hp[won ? 0 : 1]).toBe(0)
    expect(JSON.stringify(profile)).toBe(before)
  }, 60_000)
})
