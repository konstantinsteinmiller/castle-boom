// @vitest-environment jsdom
// Return to Sender: the first shot of a turn comes at the gunner alone, a tap in
// its gold moment strikes it back, and whoever misses it pays for its size.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('@/game/engine/renderer', async () => (await import('./headless')).fakeRenderer())
import { begin, fakeCanvas } from './headless'
import { mulberry32 } from '@/game/world/rng'
import { hud, link } from '@/game/battle/hud'
import { backFor, breaksFor, costsFor, holdsFor, momentFor, returns, slowFor, thereFor } from '@/game/battle/rally'
import { castlePlan } from '@/game/data/castles'
import { noLevels } from '@/game/data/upgrades'

type Duel = { returned: number; holds: number; back: boolean; swing: boolean; foe: { out: boolean } }
type Air = { mine: boolean; kind: string; hits: number; life: number; t: number; n: number; duel: Duel | null }
type Inner = { balls: Air[]; threats: { fired: boolean; done: boolean; duel: boolean; at: number }[]; fortHp: number; castle: { share: number }; guns: { ready: boolean }[] }
beforeEach(() => { fakeCanvas(); returns.on = true; vi.spyOn(Math, 'random').mockImplementation(mulberry32(11)) })
afterEach(() => { returns.on = false; link.learning = () => false; vi.restoreAllMocks() })

const DT = 1 / 60
/** One enemy turn after a volley into the sky. `play` is called every picture of it. */
const turn = async (n: number, play: (m: Awaited<ReturnType<typeof begin>>['m'], inner: Inner) => void, holds?: number) => {
  const { m, ended } = await begin(castlePlan(n), { ...noLevels(), walls: 25, guard: 2 })
  const inner = m as unknown as Inner
  let t = 0
  while (hud.phase !== 'enemy' && t < 60) { if (hud.phase === 'aim') { m.setAim(-0.94, 0.86); m.fire() } m.render(0, DT); t += DT }
  const before = { fort: inner.fortHp, share: inner.castle.share, shooters: hud.guns + hud.mages + hud.frost }
  let most = 0, others = 0
  const seen = new Set<number>()
  t = 0
  while (hud.phase === 'enemy' && t < 90) {
    for (const b of inner.balls) {
      if (b.duel && holds !== undefined) b.duel.holds = holds
      if (b.duel) most = Math.max(most, b.duel.returned)
      if (!b.duel && inner.balls.some(o => o.duel)) others++
      seen.add(b.n)
    }
    play(m, inner)
    m.render(0, DT)
    t += DT
  }
  const after = { fort: inner.fortHp, share: inner.castle.share, shooters: hud.guns + hud.mages + hud.frost }
  return { m, ended, before, after, most, others, seen: seen.size, seconds: t }
}

describe('return to sender', () => {
  it('struck back until she misses: she is off the wall and her tower broken; the others wait, and come after', async () => {
    const r = await turn(6, (m) => { if (hud.gold) m.tap(5, 5) }, 3)
    expect(r.most).toBe(4)
    expect(r.after.shooters).toBeLessThan(r.before.shooters)
    expect(r.after.share).toBeLessThan(r.before.share)
    expect(r.others, 'nothing else in the air with it').toBe(0)
    expect(r.seen, 'the others still had their turn').toBeGreaterThan(1)
    expect(r.seconds).toBeLessThan(60)
    expect(hud.phase).toBe('aim')
    expect(hud.rally).toBe(0)
    r.m.dispose()
  }, 30_000)

  it('missed after three returns it costs more than left alone', async () => {
    const alone = await turn(1, () => {}, 9)
    alone.m.dispose()
    const missed = await turn(1, (m, inner) => { if (hud.gold && inner.balls.find(b => b.duel)!.duel!.returned < 3) m.tap(5, 5) }, 9)
    expect(missed.most).toBe(3)
    expect(missed.before.fort - missed.after.fort).toBeGreaterThan((alone.before.fort - alone.after.fort) * 1.1)
    missed.m.dispose()
  }, 30_000)

  it('early a small gun shoots it down as ever, in a rally too: no harm on either side', async () => {
    const r = await turn(1, (m, inner) => {
      const b = inner.balls.find(o => o.duel)
      if (!b) { m.fire(); return }
      if (hud.gold ? b.duel!.returned < 1 : b.duel!.returned >= 1 && !b.duel!.back && b.t > 0.1) m.fire()
    }, 9)
    expect(r.most).toBe(1)
    expect(r.after.share).toBe(r.before.share)
    r.m.dispose()
  }, 30_000)

  it('while it is learned a tap too soon spends nothing, and the moment is long', async () => {
    link.learning = () => true
    let gold = 0, tooSoon = 0
    const r = await turn(1, (m, inner) => {
      const b = inner.balls.find(o => o.duel && !o.duel.back)
      if (hud.gold && !b?.duel?.returned) gold++
      else if (b && !b.duel!.swing && b.t < 0.6) { m.fire(); tooSoon++; expect(inner.guns.every(g => g.ready)).toBe(true) }
      if (gold > 60) m.fire()
    }, 0)
    expect(tooSoon).toBeGreaterThan(5)
    expect(r.most).toBe(1)
    r.m.dispose()
  }, 30_000)

  it('without the flag nobody is challenged', async () => {
    returns.on = false
    let gold = false
    const r = await turn(6, () => { gold ||= hud.gold })
    expect(gold).toBe(false)
    expect(r.most).toBe(0)
    r.m.dispose()
  }, 30_000)

  it('each return is quicker, bigger and dearer, and never too quick for a finger', () => {
    for (let n = 1; n < 9; n++) {
      expect(thereFor(n + 1)).toBeLessThanOrEqual(thereFor(n))
      expect(backFor(n)).toBeGreaterThan(momentFor(n, false) * slowFor(false, true))
      expect(momentFor(n, false)).toBeGreaterThanOrEqual(0.4)
      expect(breaksFor(n + 1).power * breaksFor(n + 1).blows).toBeGreaterThan(breaksFor(n).power * breaksFor(n).blows)
      expect(costsFor(n + 1)).toBeGreaterThanOrEqual(costsFor(n))
    }
    expect(holdsFor('cannon', 9, 0.99)).toBe(0)
    expect(holdsFor('fire', 1, 0.99)).toBe(2)
    expect(holdsFor('fire', 30, 0.99)).toBe(5)
  })
})
