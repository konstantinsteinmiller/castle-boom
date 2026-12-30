// @vitest-environment jsdom
// The battle as it is played, start to end, without a picture: it always ends,
// every blow is announced where it will land, and nobody is hit unwarned.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Vector3 } from 'three'
vi.mock('@/game/engine/renderer', async () => (await import('./headless')).fakeRenderer())
import { begin, fakeCanvas, playThrough } from './headless'
import { mulberry32 } from '@/game/world/rng'
import { hud } from '@/game/battle/hud'
import { BITE_R } from '@/game/battle/marks'
import { castlePlan } from '@/game/data/castles'
import { noLevels } from '@/game/data/upgrades'

beforeEach(() => { fakeCanvas(); vi.spyOn(Math, 'random').mockImplementation(mulberry32(7)) })
afterEach(() => { vi.restoreAllMocks() })
type Folk = { camera: import('three').Camera; castle: { blast: () => unknown[] }; strikeWall: (x: number, y: number, z: number) => void; shooters: { rig: { root: { position: Vector3 } } }[] }
type Air = { mine: boolean; kind: 'cannon' | 'fire' | 'ice'; hits: number; marked: number; t: number; life: number; x: number; y: number; z: number; n: number }
type Inner = { balls: Air[]; guns: { ready: boolean; frozen: number; wait: number }[]; shooters: { out: boolean; hurt: number; nerve: number; kind: string }[];  threats: { n: number; at: number; col: number; fired: boolean; done: boolean }[]; clock: number; strikeFort: (b: { x: number; y: number; z: number; n: number }) => void; marks: { lands: { mesh: { visible: boolean; position: Vector3 } }[] } }

describe('a battle', () => {
  it('fired at the middle again and again, the first castle comes down; the result is told once', async () => {
    const { m, ended } = await begin(castlePlan(1), { ...noLevels(), walls: 20 })
    let k = 0
    playThrough(m, ended, { aim: () => m.setAim([-0.12, 0.12, 0, -0.2, 0.2][k++ % 5]!, -0.1) })
    for (let n = 0; n < 90; n++) m.render(0, 1 / 30)
    expect(ended).toHaveLength(1)
    expect(ended[0]).toMatchObject({ won: true, castle: 1, broken: 1 })
    expect(ended[0]!.stars).toBeGreaterThanOrEqual(1)
    m.dispose()
  }, 30_000)

  it('shot past every time, the fort falls instead: a defeat, no stars, little broken', async () => {
    const { m, ended } = await begin(castlePlan(2))
    playThrough(m, ended, { aim: () => m.setAim(-0.94, 0.86) })
    expect(ended).toHaveLength(1)
    expect(ended[0]).toMatchObject({ won: false, stars: 0, fort01: 0 })
    expect(ended[0]!.broken).toBeLessThan(0.3)
    m.dispose()
  }, 30_000)

  it('every blow on the fort lies inside its mark, which has been up for 1.4 s and more', async () => {
    const { m, ended } = await begin(castlePlan(5))
    const inner = m as unknown as Inner
    const since = new Map<number, number>()
    const blows: { off: number; warned: number }[] = []
    const hit = inner.strikeFort.bind(m)
    inner.strikeFort = (b) => {
      const at = inner.marks.lands[b.n]!.mesh.position
      blows.push({ off: Math.hypot(b.x - at.x, b.z - at.z), warned: inner.clock - since.get(b.n)! })
      hit(b)
    }
    playThrough(m, ended, {
      aim: () => m.setAim(-0.94, 0.86),
      each: () => {
        if (hud.phase !== 'enemy') { since.clear(); return }
        inner.marks.lands.forEach((l, n) => { if (l.mesh.visible && !since.has(n)) since.set(n, inner.clock) })
      }
    })
    expect(blows.length).toBeGreaterThan(3)
    for (const b of blows) {
      expect(b.off).toBeLessThan(BITE_R)
      expect(b.warned).toBeGreaterThan(1.4)
    }
    m.dispose()
  }, 30_000)

  it('shots that are shot down do no harm', async () => {
    const run = async (guard01: number) => {
      const { m, ended } = await begin(castlePlan(2))
      playThrough(m, ended, { aim: () => m.setAim(-0.94, 0.86), guard01 })
      const r = ended[0]!
      m.dispose()
      return r
    }
    const idle = await run(0), busy = await run(1)
    expect(idle.shotDown).toBe(0)
    expect(busy.shotDown).toBeGreaterThan(0)
    expect(busy.volleys).toBeGreaterThan(idle.volleys)
  }, 30_000)

  it('a small gun meets the shot in the air: one ball, then it has to load', async () => {
    const { m, ended } = await begin(castlePlan(6), { ...noLevels(), walls: 20, guard: 2 })
    const inner = m as unknown as Inner
    let before = 0, met = 0, shells = 0
    const cracked = new Set<Air>()
    playThrough(m, ended, {
      seconds: 90, aim: () => m.setAim(-0.94, 0.86), guard01: 6,
      each: () => {
        // Never more fired at one than it takes, never a gun that is still loading
        for (const b of inner.balls) {
          expect(b.marked).toBeLessThanOrEqual(b.hits)
          if (b.kind === 'ice' && b.hits === 1 && !cracked.has(b)) { cracked.add(b); shells++ }
        }
        expect(hud.guard).toBe(inner.guns.filter(g => g.ready).length)
        if (hud.guard < before) met++
        before = hud.guard
      }
    })
    expect(inner.guns).toHaveLength(3)
    expect(met).toBeGreaterThan(3)
    expect(shells, 'ice loses its shell first').toBeGreaterThan(0)
    m.dispose()
  }, 30_000)

  it('ice that comes through whole freezes a small gun, fire goes on burning, and the frost ends', async () => {
    const { m, ended } = await begin(castlePlan(6), { ...noLevels(), walls: 25, fort: 3, guard: 2 })
    const inner = m as unknown as Inner & { burnFor: number }
    let frozen = 0, burnt = 0, longest = 0
    playThrough(m, ended, {
      seconds: 90, aim: () => m.setAim(-0.94, 0.86),
      each: () => {
        for (const g of inner.guns) { if (g.frozen > 0) frozen++; longest = Math.max(longest, g.frozen) }
        if (inner.burnFor > 0) burnt++
      }
    })
    expect(frozen).toBeGreaterThan(0)
    expect(longest).toBeLessThan(4)
    expect(burnt).toBeGreaterThan(0)
    m.dispose()
  }, 30_000)

  it('no more shots come at once than the difficulty says', async () => {
    for (const d of ['easy', 'hard'] as const) {
      const plan = castlePlan(6, 0, d)
      const { m, ended } = await begin(plan, { ...noLevels(), walls: 25 })
      const inner = m as unknown as Inner
      let most = 0
      playThrough(m, ended, {
        seconds: 60, aim: () => m.setAim(-0.94, 0.86),
        each: () => {
          const landing = inner.threats.map(t => t.at)
          for (const a of landing) most = Math.max(most, landing.filter(b => b >= a && b < a + 1.4).length)
        }
      })
      expect(most, d).toBe(Math.min(plan.together, plan.shooters.length))
      m.dispose()
    }
  }, 30_000)

  it('a volley at a defender throws them off the wall', async () => {
    const { m, ended } = await begin(castlePlan(4), { ...noLevels(), walls: 25 })
    const inner = m as unknown as Inner & Folk
    // (Held on them through the volley, as a player does: the view still turns while the first ball flies.)
    const aim = (): void => {
      const s = inner.shooters.find(o => !o.out)
      if (!s) { m.setAim(0, 0); return }
      inner.camera.updateMatrixWorld()
      const p = s.rig.root.position.clone(); p.y += 1.9; p.project(inner.camera)
      m.setAim(p.x, p.y)
    }
    playThrough(m, ended, { seconds: 60, aim, each: () => { if (hud.phase === 'volley') aim() } })
    expect(inner.shooters.filter(s => s.out).length).toBeGreaterThan(1)
    m.dispose()
  }, 30_000)

  it('splinters close by hurt: they miss their turn, and a second time they are off', async () => {
    const { m, ended } = await begin(castlePlan(4), { ...noLevels(), walls: 25, powder: 0 })
    const inner = m as unknown as Inner & Folk
    inner.castle.blast = () => []
    const s = inner.shooters[0]!, p = s.rig.root.position
    let fired = 0, asked = false
    playThrough(m, ended, {
      seconds: 40, aim: () => { m.setAim(-0.94, 0.86); if (!s.hurt && s.nerve === 2) inner.strikeWall(p.x + 1, p.y - 1, p.z + 1) },
      each: () => { if (hud.phase === 'enemy' && s.hurt) { asked = true; if (inner.threats.some(t => (t as unknown as { s: unknown }).s === s)) fired++ } }
    })
    expect(asked).toBe(true)
    expect(fired).toBe(0)
    expect(s.hurt, 'up again for the turn after').toBe(0)
    expect(s.out).toBe(false)
    inner.strikeWall(p.x + 1, p.y - 1, p.z + 1)
    expect(s.out).toBe(true)
    m.dispose()
  }, 30_000)

  it('no marks are left over once it is the player\'s turn', async () => {
    const { m, ended } = await begin(castlePlan(3))
    let seen = 0, stray = 0
    playThrough(m, ended, {
      aim: () => m.setAim(0, -0.1),
      each: () => {
        const up = (m as unknown as Inner).marks.lands.filter(l => l.mesh.visible).length
        if (hud.phase === 'enemy') seen += up; else stray += up
      }
    })
    expect(seen).toBeGreaterThan(0)
    expect(stray).toBe(0)
    m.dispose()
  }, 30_000)
})
