// @vitest-environment jsdom
// Rip it out: after the enemy's last shot one harpoon tears a weak tower down.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('@/game/engine/renderer', async () => (await import('./headless')).fakeRenderer())
import { Quaternion, Vector3, type Camera } from 'three'
import { aimLikeAPlayer, begin, fakeCanvas, playThrough } from './headless'
import { returns } from '@/game/battle/rally'
import { coplanarPairs } from '../game/coplanar'
import { mulberry32 } from '@/game/world/rng'
import { hud, link } from '@/game/battle/hud'
import { Chunk } from '@/game/battle/chunks'
import { Harpoon, RIP_FROM, RIP_TIME, Sway, rips, weakest } from '@/game/battle/harpoon'
import { Structure, U, type Cell } from '@/game/battle/structure'
import { FALLS_AT } from '@/game/battle/rules'
import { castlePlan } from '@/game/data/castles'
import { noLevels } from '@/game/data/upgrades'
import type { BattleMode } from '@/game/battle/mode'

type Inner = {
  castle: Structure; camera: Camera; sway: Sway | null; waits: Cell | null; chunks: unknown[]; phase: string; clock: number
  give: (hole: null) => void; weakAt: (v: Vector3) => Vector3 | null; inReach: (c: Cell) => boolean; harpoon: Harpoon | null
  shooters: { cell: Cell; out: boolean; rig: { root: { position: Vector3 } } }[]
}
beforeEach(() => { fakeCanvas(); rips.on = true; vi.spyOn(Math, 'random').mockImplementation(mulberry32(11)) })
afterEach(() => { rips.on = false; link.hooking = () => false; vi.restoreAllMocks() })

const DT = 1 / 60
const until = (m: BattleMode, done: () => boolean, most = 60, each = () => {}): number => {
  let t = 0
  while (!done() && t < most) { each(); m.render(0, DT); t += DT }
  return t
}
/** A volley into the sky, and before it lands one storey of the castle's front is made weak: a `share` of its strength left. */
const weaken = async (n: number, share: number) => {
  const { m, ended } = await begin(castlePlan(n), { ...noLevels(), walls: 25, guard: 2 })
  const inner = m as unknown as Inner
  until(m, () => hud.phase === 'watch', 20, () => { if (hud.phase === 'aim') { m.setAim(-0.94, 0.86); m.fire() } })
  const s = inner.castle
  const c = s.cells.filter(o => o.state === 'stands' && inner.inReach(o)).sort((a, b) => s.loadOn(b) - s.loadOn(a))[0]!
  c.hp = c.max * share
  inner.give(null)
  return { m, ended, inner, c, load: s.loadOn(c) }
}
const aimAtIt = (m: BattleMode, inner: Inner): void => {
  const p = inner.weakAt(new Vector3())!.project(inner.camera)
  m.setAim(p.x, p.y)
}

describe('what is weak', () => {
  const tower = () => new Structure([[6, 6, 6]], 100)
  it('a storey shot half to pieces with two or more on top; of several the one that brings most down', () => {
    const s = tower()
    expect(weakest(s, () => true)).toBeNull()
    s.get(1, 0, 3)!.hp = 30
    expect(weakest(s, () => true)!.falls).toHaveLength(3)
    s.get(2, 0, 1)!.hp = 30
    expect(weakest(s, () => true)!.cell).toBe(s.get(2, 0, 1))
    expect(weakest(s, c => c.i === 1)!.cell).toBe(s.get(1, 0, 3))
    s.get(1, 0, 5)!.hp = 10
    expect(weakest(s, c => c.k === 5), 'nothing on top of it').toBeNull()
  })
  it('a tower whose foot is gone and that hangs on its neighbours, whole as it is; a bridge does not', () => {
    const s = tower()
    s.remove(s.get(1, 0, 0)!, 'gone')
    expect(s.unheld()).toHaveLength(0)
    expect(weakest(s, () => true)!.cell).toBe(s.get(1, 0, 1))
    expect(weakest(new Structure([[6, 6, 6]], 100, 0, 0, 1, [[1, 0, 2]]), () => true)).toBeNull()
  })
  it('torn out it comes off its neighbours in one piece with its roof, and asking changes nothing', () => {
    const s = new Structure([[6, 6, 6]], 100, 0, 0, 1, [], [[1, 0, 'cone']])
    const c = s.get(1, 0, 2)!
    expect(s.fallsWith(c)).toHaveLength(1)
    expect(s.fallsWith(c, true)).toHaveLength(4)
    expect(s.standing).toBe(18)
    const piece = s.tear(c)
    expect(piece.map(o => o.k)).toEqual([3, 4, 5, 6])
    expect(piece[3]!.cap).toBe('cone')
    expect(s.get(1, 0, 3)).toBeNull()
  })
  it('a swaying tower falls on from where it leans, without a jump', () => {
    const s = tower(), sway = new Sway(s, s.get(0, 0, 1)!, s.fallsWith(s.get(0, 0, 1)!, true))
    sway.at(1.3, 1, false)
    const k = new Chunk(s, sway.cells, null, 0.5)
    k.leaned(new Quaternion().copy(sway.turn), sway.foot)
    for (const c of sway.cells) {
      const was = new Vector3(s.cx(c), s.cy(c), s.cz(c)).applyMatrix4(sway.matrix)
      expect(k.where(c, new Vector3()).distanceTo(was)).toBeLessThan(1e-6)
      expect(Math.abs(was.z - s.cz(c)), 'it leans, it does not lie').toBeLessThan(U / 2)
    }
  })
})

describe('the harpoon', () => {
  it('a weak tower sways through their turn, and the harpoon tears it down after the last shot', async () => {
    const { m, inner, c, load } = await weaken(6, 0.5)
    until(m, () => hud.phase === 'enemy')
    until(m, () => hud.phase !== 'enemy', 90, () => { expect(inner.sway?.cell).toBe(c) })
    expect(hud.phase).toBe('hook')
    expect(hud.hook).toBe(true)
    const before = inner.castle.standing, bites = hud.hookedId
    m.fire()
    expect(hud.hook, 'a tap left over from their turn does not cost it').toBe(true)
    until(m, () => false, 0.6, () => aimAtIt(m, inner))
    m.fire()
    expect(hud.hook).toBe(false)
    const t = until(m, () => hud.phase !== 'hook', 20)
    expect(t).toBeLessThan(9)
    expect(hud.phase).toBe('aim')
    expect(hud.hookedId).toBe(bites + 1)
    expect(c.state).toBe('gone')
    expect(before - inner.castle.standing).toBeGreaterThanOrEqual(load + 1)
    expect(inner.sway).toBeNull()
    expect(inner.harpoon!.root.visible).toBe(false)
    m.dispose()
  }, 30_000)

  it('a frame about to give way waits for it, with those on it, and falls by itself when nobody throws', async () => {
    const { m, inner, c, load } = await weaken(12, 0.02)
    expect(load).toBeGreaterThan(4)
    expect(inner.waits).toBe(c)
    until(m, () => hud.phase === 'hook', 90, () => { expect(c.state).toBe('stands') })
    const before = inner.castle.standing, bites = hud.hookedId
    const t = until(m, () => hud.phase !== 'hook', 20)
    expect(t).toBeGreaterThan(RIP_TIME)
    expect(c.state).toBe('gone')
    expect(inner.castle.standing).toBeLessThan(before)
    expect(hud.hookedId).toBe(bites)
    expect(hud.phase).toBe('aim')
    m.dispose()
  }, 30_000)

  it('thrown beside it, it breaks nothing', async () => {
    const { m, inner, c } = await weaken(6, 0.5)
    until(m, () => hud.phase === 'hook', 90)
    const before = inner.castle.standing
    until(m, () => false, 0.6)
    m.setAim(0.94, 0.86)
    m.fire()
    until(m, () => hud.phase !== 'hook', 20)
    expect(c.state).toBe('stands')
    expect(inner.castle.standing).toBe(before)
    m.dispose()
  }, 30_000)

  it('a finger on the tower throws at once; far from it, it only aims', async () => {
    const { m, inner } = await weaken(6, 0.5)
    until(m, () => hud.phase === 'hook', 90)
    until(m, () => false, 1.2)
    const p = inner.weakAt(new Vector3())!.project(inner.camera)
    expect(m.tapHook(1200, 40)).toBe(false)
    expect(hud.hook).toBe(true)
    m.render(0, DT)
    p.copy(inner.weakAt(new Vector3())!).project(inner.camera)
    expect(m.tapHook((p.x * 0.5 + 0.5) * 1280, (0.5 - p.y * 0.5) * 720)).toBe(true)
    expect(hud.hook).toBe(false)
    m.dispose()
  }, 30_000)

  it('the last blow wins the battle there and then', async () => {
    const { m, inner, ended } = await weaken(6, 0.5)
    until(m, () => hud.phase === 'hook', 90)
    const s = inner.castle
    // As little left as one tower more would bring down
    for (const c of [...s.cells].sort((a, b) => b.k - a.k)) if (s.standing / s.total > FALLS_AT + 0.004 && c.state === 'stands' && !inner.sway!.cells.includes(c)) s.remove(c, 'gone')
    until(m, () => false, 0.6, () => aimAtIt(m, inner))
    m.fire()
    until(m, () => ended.length > 0, 30)
    expect(ended[0]!.won).toBe(true)
    m.dispose()
  }, 30_000)

  it('nothing weak, a castle of the first lessons, or no flag: their turn ends as ever', async () => {
    for (const [n, on, share] of [[6, true, 1], [RIP_FROM - 1, true, 0.5], [6, false, 0.5]] as const) {
      rips.on = on
      const { m, inner } = await weaken(n, share)
      const seen = new Set<string>()
      until(m, () => hud.phase === 'aim', 90, () => { seen.add(hud.phase) })
      expect([...seen]).not.toContain('hook')
      expect(inner.sway).toBeNull()
      m.dispose()
    }
  }, 60_000)

  it('whole battles with it and with shots struck back come to their end', async () => {
    returns.on = true
    const first = hud.hookedId
    for (const n of [3, 8, 12]) {
      const { m, ended } = await begin(castlePlan(n), { ...noLevels(), powder: n, walls: 25, guard: 3 })
      const inner = m as unknown as Inner, rng = mulberry32(n)
      playThrough(m, ended, { aim: aimLikeAPlayer(1.6, rng), guard01: 0.3, seconds: 500, each: () => {
        if (hud.gold) m.tap(5, 5)
        if (hud.hook) { aimAtIt(m, inner); m.fire() }
      } })
      expect(ended[0]?.won, `castle ${n}`).toBe(true)
      m.dispose()
    }
    // (A tower that only needs a pull is not in every battle.)
    expect(hud.hookedId - first).toBeGreaterThan(1)
    returns.on = false
  }, 60_000)

  it('has no two faces in one plane', () => {
    const h = new Harpoon()
    expect(coplanarPairs(h.root.children.slice(0, 1).map(o => (o as unknown as { geometry: import('three').BufferGeometry }).geometry))).toEqual([])
    h.dispose()
  })
})
