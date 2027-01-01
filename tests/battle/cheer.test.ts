// @vitest-environment jsdom
// Somebody who cheers: our soldiers in the rubble, and how the win goes on with and without them.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('@/game/engine/renderer', async () => (await import('./headless')).fakeRenderer())
import { readFileSync } from 'node:fs'
import { Mesh, type Group, type Object3D, type Vector3 } from 'three'
import { begin, fakeCanvas } from './headless'
import { castlePlan } from '@/game/data/castles'
import { noLevels } from '@/game/data/upgrades'
import { CHEERS_FOR, FLAG_AT, cheers } from '@/game/battle/cheerOn'
import { Cheerers } from '@/game/battle/cheer'
import { MOVES } from '@/game/battle/moves'
import { readFigure } from '@/game/battle/rig'
import { hud } from '@/game/battle/hud'
import type { BattleMode } from '@/game/battle/mode'
import type { DeviceTier } from '@/game/engine/sceneTier'

const DT = 1 / 60
type Inner = { win(): void; cheerers: Cheerers | null; phase: string }
const inside = (m: BattleMode): Inner => m as unknown as Inner
const until = (m: BattleMode, done: () => boolean, most: number): number => { let t = 0; while (!done() && t < most) { m.render(0, DT); t += DT } return t }

beforeEach(() => { fakeCanvas(); cheers.on = true })
afterEach(() => { cheers.on = false })

const won = async (tier: DeviceTier, n = 2) => {
  const b = await begin(castlePlan(n), { ...noLevels(), walls: 20 }, tier)
  for (let k = 0; k < 40 && !inside(b.m).cheerers; k++) await new Promise(r => setTimeout(r, 25))
  until(b.m, () => hud.phase === 'aim', 20)
  inside(b.m).win()
  return b
}

describe('after a win', () => {
  it('they run in, the sign comes with the flag, and the results after it', async () => {
    const { m, ended } = await won('strong')
    const c = inside(m).cheerers!
    expect(c).toBeTruthy()
    expect(c.root.visible).toBe(false)
    until(m, () => c.runs, 20)
    expect(c.root.visible).toBe(true)
    expect(hud.ended).toBe('')
    const t = until(m, () => hud.ended === 'won', 20)
    expect(Math.abs(t - FLAG_AT)).toBeLessThan(0.3)
    expect(ended).toHaveLength(0)
    expect(until(m, () => ended.length > 0, 20)).toBeLessThan(CHEERS_FOR)
    expect(ended).toHaveLength(1)
    m.dispose()
  })

  it('once the flag stands a tap goes on, and the results come once', async () => {
    const { m, ended } = await won('strong')
    until(m, () => inside(m).cheerers!.runs, 20)
    m.fire()
    expect(ended).toHaveLength(0)
    until(m, () => inside(m).cheerers!.waves, 20)
    m.fire()
    expect(ended).toHaveLength(1)
    until(m, () => false, 8)
    expect(ended).toHaveLength(1)
    m.dispose()
  })

  it('a weak device has nobody, and its win is as it was; nor has anybody without the flag', async () => {
    for (const weak of [true, false]) {
      cheers.on = weak
      const { m, ended } = await won(weak ? 'weak' : 'strong')
      expect(inside(m).cheerers).toBeNull()
      until(m, () => ended.length > 0, 20)
      expect(ended).toHaveLength(1)
      m.dispose()
    }
  })
})

describe('the soldiers', () => {
  const file = readFileSync('src/assets/models/cast-gunner.glb')
  const figure = readFigure(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer)
  const hill = (x: number, z: number): number => Math.max(0, 3 - Math.hypot(x, z) * 0.4)

  it('everybody is there before the flag goes in, on the rubble, and looks at us', () => {
    const dust = vi.fn(), c = new Cheerers(figure, '#6b97f5', hill, dust)
    c.start(0, 0)
    const men = (c as unknown as { runners: { rig: { root: Group; playing: unknown }; to: Vector3 }[] }).runners
    expect(men).toHaveLength(5)
    for (let t = 0; t < FLAG_AT - 0.1; t += DT) c.update(DT)
    for (const r of men) expect(Math.hypot(r.rig.root.position.x - r.to.x, r.rig.root.position.z - r.to.z)).toBeLessThan(0.05)
    expect(dust).not.toHaveBeenCalled()
    for (let t = 0; t < 2; t += DT) c.update(DT)
    expect(dust).toHaveBeenCalledTimes(1)
    for (const r of men) {
      const p = r.rig.root.position
      expect(p.y).toBeGreaterThanOrEqual(hill(p.x, p.z) * 0.85)
      expect(Math.cos(r.rig.root.rotation.y)).toBeGreaterThan(0.8)
      expect(r.rig.playing).toBe(MOVES.cheer)
    }
    c.dispose()
  })

  it('they cost little: 16,000 triangles and a dozen draws, all at the very end', () => {
    const c = new Cheerers(figure, '#6b97f5', hill, () => {})
    let tris = 0, draws = 0
    c.root.traverse((o: Object3D) => { if (o instanceof Mesh) { const g = o.geometry; draws++; tris += (g.index?.count ?? g.attributes.position.count) / 3 } })
    expect(tris).toBeLessThan(16_000)
    expect(draws).toBeLessThanOrEqual(13)
    c.dispose()
  })

  it('a foot on the ground goes back as fast as they run', () => {
    const k = MOVES.run.keys
    expect(MOVES.run.loop).toBe(true)
    expect(k[0]!.v).toEqual(k[k.length - 1]!.v)
  })
})
