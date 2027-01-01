// @vitest-environment jsdom
// Castles that roll or fly (VITE_APP_BATTLE_MODES): the motion, what can be hit, the fall, and whole battles.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { appendFileSync } from 'node:fs'
import { Matrix4, Vector3, type Camera, type InstancedMesh, type Mesh } from 'three'
vi.mock('@/game/engine/renderer', async () => (await import('./headless')).fakeRenderer())
import { begin, fakeCanvas, playThrough } from './headless'
import { coplanarPairs } from '../game/coplanar'
import { hud } from '@/game/battle/hud'
import { Motion, carriageOf, modes, type Carriage } from '@/game/battle/carriage'
import { Carrier } from '@/game/battle/carrier'
import { castleOf } from '@/game/battle/building'
import { Chunk } from '@/game/battle/chunks'
import { LANDS } from '@/game/battle/land'
import type { BattleMode } from '@/game/battle/mode'
import type { Structure } from '@/game/battle/structure'
import { castlePlan } from '@/game/data/castles'
import { mulberry32 } from '@/game/world/rng'
import { Fog } from 'three'

beforeAll(() => { fakeCanvas() })
beforeEach(() => { modes.on = true; modes.all = null; vi.spyOn(Math, 'random').mockImplementation(mulberry32(5)) })
afterEach(() => { modes.on = false; modes.all = null })
const KINDS: Carriage[] = ['rolls', 'flies']
interface Inner { castle: Structure; carrier: Carrier | null; camera: Camera; shooters: { cell: { i: number; j: number; k: number }; rig: { root: { position: Vector3 } }; out: boolean }[]; kit: { root: { position: Vector3 } }; homeKit: unknown; turn: number }
const inside = (m: BattleMode): Inner => m as unknown as Inner
const aimAt = (m: BattleMode, x: number, y: number, z: number): void => {
  const { camera } = inside(m)
  camera.updateMatrixWorld()
  const p = new Vector3(x, y, z).project(camera)
  m.setAim(p.x, p.y)
}

describe('which castles move', () => {
  it('the first two teach the game; then every other one, rolling and flying in turns', () => {
    expect(Array.from({ length: 10 }, (_, k) => carriageOf(k + 1))).toEqual([null, null, 'rolls', null, 'flies', null, 'rolls', null, 'flies', null])
    modes.on = false
    expect(Array.from({ length: 10 }, (_, k) => carriageOf(k + 1)).every(k => k === null)).toBe(true)
  })

  it('without the flag nothing is there', async () => {
    modes.on = false
    const { m } = await begin(castlePlan(3))
    expect(inside(m).carrier).toBeNull()
    expect(inside(m).homeKit).toBeNull()
    expect(inside(m).castle.deck).toBeNull()
    m.dispose()
  })
})

describe.each(KINDS)('the motion: it %s', (kind) => {
  it('eases in and out, never jumps, and stays within its way', () => {
    const s = castleOf(castlePlan(3)), m = new Motion(kind, s, 50)
    let last = s.x, fast = 0
    for (let t = 0; t < 40; t += 1 / 40) {
      m.step(1 / 40, t < 30)
      fast = Math.max(fast, Math.abs(s.x - last) * 40)
      last = s.x
      expect(Math.abs(s.x)).toBeLessThanOrEqual(m.way.aside + 1e-6)
    }
    expect(fast).toBeGreaterThan(1)
    expect(fast).toBeLessThan(3.2)
    const x = s.x
    m.step(1, false)
    expect(s.x).toBe(x)
  })

  it('knows where it will be: the gun can lead', () => {
    const s = castleOf(castlePlan(3)), m = new Motion(kind, s, 50)
    for (let t = 0; t < 2.5; t += 1 / 40) m.step(1 / 40, true)
    const by = m.ahead(1.2), x = s.x, y = s.y
    for (let k = 0; k < 48; k++) m.step(1 / 40, true)
    expect(s.x - x).toBeCloseTo(by.x, 2)
    expect(s.y - y).toBeCloseTo(by.y, 2)
  })

  it('half of its wheels or crystals gone: slower first, then down it comes, once', () => {
    const s = castleOf(castlePlan(3)), m = new Motion(kind, s, 50)
    m.drives.slice(0, m.needs - 1).forEach((d) => { expect(m.blast(s.x + d.x, s.y + d.y, d.z, 1000, 1)).toEqual([d]) })
    expect(m.state).toBe('moves')
    const d = m.drives[m.needs - 1]!
    m.blast(s.x + d.x, s.y + d.y, d.z, 1000, 1)
    expect(m.state).toBe('falls')
    let landed = 0
    for (let t = 0; t < 3; t += 1 / 40) if (m.step(1 / 40, true).landed) landed++
    expect(landed).toBe(1)
    expect(s.y).toBe(m.way.rest)
    expect(m.weakFeet().size).toBeGreaterThan(0)
  })

  it('no two faces in one plane, and none under the castle', () => {
    for (const n of [3, 5]) {
      const s = castleOf(castlePlan(n)), c = new Carrier(kind, s, 50, LANDS.meadow, new Fog('#fff'), false)
      const geos = c.root.children.filter(o => o.visible && !(o as InstancedMesh).isInstancedMesh).map(o => (o as Mesh).geometry)
      const at = new Matrix4(), turning = c.root.children.find(o => (o as InstancedMesh).isInstancedMesh) as InstancedMesh
      for (let k = 0; k < c.drives.length; k++) { turning.getMatrixAt(k, at); geos.push(turning.geometry.clone().applyMatrix4(at)) }
      expect(coplanarPairs(geos).map(p => p.at.toArray().map(v => v.toFixed(2)).join())).toEqual([])
    }
  })
})

describe('what is on it goes along', () => {
  it('a piece that falls keeps its own way when the castle moves on', () => {
    const s = castleOf(castlePlan(3)), m = new Motion('rolls', s, 50)
    for (let t = 0; t < 1; t += 1 / 40) m.step(1 / 40, true)
    const c = s.topOf(0, 1)!, x = s.cx(c), y = s.cy(c)
    const k = new Chunk(s, [c, s.get(0, 1, c.k - 1)!], null, 0.5)
    for (const o of k.cells) s.remove(o, 'falls')
    k.step(1 / 40)
    s.x += 3
    const p = k.where(c).clone()
    expect(p.x).toBeCloseTo(x, 0)
    expect(p.y).toBeCloseTo(y, 0)
    // Drawn where it is: from the castle's own measures to the world
    const drawn = new Vector3(x - (s.x - 3), y - s.y, s.cz(c)).applyMatrix4(k.ride)
    expect(drawn.distanceTo(p)).toBeLessThan(0.01)
  })

  it.each(KINDS)('crew, walls and floor: it %s', async (kind) => {
    modes.all = kind
    const { m } = await begin(castlePlan(3))
    const { castle, shooters, kit } = inside(m)
    const off = shooters.map(s => s.rig.root.position.x - castle.cx(s.cell)), high = shooters.map(s => s.rig.root.position.y - castle.foot(s.cell))
    m.skip()
    let far = 0
    for (let t = 0; t < 6; t += 1 / 30) { m.render(0, 1 / 30); far = Math.max(far, Math.abs(castle.x)) }
    expect(far).toBeGreaterThan(2)
    shooters.forEach((s, n) => {
      expect(s.rig.root.position.x - castle.cx(s.cell)).toBeCloseTo(off[n]!, 4)
      expect(s.rig.root.position.y - castle.foot(s.cell)).toBeCloseTo(high[n]!, 4)
    })
    expect(kit.root.position.x).toBe(castle.x)
    expect(kit.root.position.y).toBe(castle.y)
    m.dispose()
  })
})

describe('shooting at it', () => {
  it.each(KINDS)('what the reticle is on when the gun fires is what gets hit: it %s', async (kind) => {
    modes.all = kind
    const { m } = await begin(castlePlan(3))
    const { castle } = inside(m)
    const cell = castle.get(0, 0, 1)!
    const hold = (): void => { aimAt(m, castle.cx(cell), castle.cy(cell), castle.cz(cell) + 2) }
    for (let t = 0; t < 12 && hud.phase !== 'aim'; t += 1 / 30) m.render(0, 1 / 30)
    // In full motion, not at a turning point
    for (let t = 0; t < 2.6 || Math.abs(castle.x) > 2.5; t += 1 / 30) { hold(); m.render(0, 1 / 30) }
    m.fire()
    for (let t = 0; t < 3; t += 1 / 30) { if (hud.phase === 'volley') hold(); m.render(0, 1 / 30) }
    expect(cell.hp).toBeLessThan(cell.max * 0.5)
    m.dispose()
  })

  it.each(KINDS)('it stands still while they shoot: it %s', async (kind) => {
    modes.all = kind
    const { m } = await begin(castlePlan(3))
    const { castle } = inside(m)
    let still = 0
    for (let t = 0; t < 40 && still < 30; t += 1 / 30) {
      const x = castle.x
      if (hud.phase === 'aim') m.fire()
      m.render(0, 1 / 30)
      if (hud.phase === 'enemy' && hud.incoming) { expect(castle.x).toBe(x); still++ }
    }
    expect(still).toBe(30)
    m.dispose()
  })
})

describe('whole battles', () => {
  // At the wheels or crystals first, then at the walls; or at the walls only
  const play = async (kind: Carriage | null, n: number, drives: boolean, seed: number) => {
    modes.on = !!kind
    modes.all = kind
    vi.spyOn(Math, 'random').mockImplementation(mulberry32(seed))
    const { m, ended } = await begin(castlePlan(n, 0, 'medium', true), { balls: 1, powder: n - 1, shell: 1, loot: 0, fort: 1, guard: 1, wall: n - 1 } as never)
    const { castle, carrier } = inside(m)
    let turn = -1, pick: { x: number; y: number; z: number } | null = null, downAt = 0, before = 1, lost = 0
    const seconds = playThrough(m, ended, {
      guard01: 0.7, seconds: 300,
      aim: () => {
        const d = drives && carrier?.state === 'moves' ? carrier.drives.find(o => o.hp > 0) : null
        if (turn !== hud.volleys || !pick) {
          turn = hud.volleys
          const seen = castle.cells.filter(c => c.state === 'stands' && !castle.cells.some(o => o.state === 'stands' && o.i === c.i && o.k === c.k && o.j < c.j) && c.k < 4).sort((a, b) => castle.loadOn(b) - castle.loadOn(a)).slice(0, 5)
          const c = seen[Math.floor(Math.random() * seen.length)]
          pick = c ? { x: castle.cx(c) - castle.x, y: castle.cy(c) - castle.y, z: castle.cz(c) + 2 } : { x: 0, y: 4, z: 0 }
        }
        const p = d ?? pick
        aimAt(m, castle.x + p.x, castle.y + p.y, p.z)
      },
      each: () => {
        if (carrier?.state === 'moves') before = castle.share
        if (carrier?.state === 'down' && !downAt) downAt = hud.volleys
        if (downAt && hud.volleys === downAt && hud.phase !== 'won') lost = Math.max(lost, before - castle.share)
      }
    })
    m.dispose()
    return { won: ended[0]?.won, volleys: ended[0]?.volleys ?? 99, seconds, downAt, lost }
  }

  it.each(KINDS)('it %s: it ends, and bringing it down pays', async (kind) => {
    const table = []
    for (const seed of [3, 8, 21]) {
      const still = await play(null, 5, false, seed), walls = await play(kind, 5, false, seed), low = await play(kind, 5, true, seed)
      table.push({ kind, seed, still: `${still.won} ${still.volleys}`, walls: `${walls.won} ${walls.volleys}`, low: `${low.won} ${low.volleys} down ${low.downAt} −${Math.round(low.lost * 100)}%` })
      for (const r of [walls, low]) expect(r.seconds).toBeLessThan(299)
      expect(low.downAt).toBeGreaterThan(0)
      expect(low.lost).toBeGreaterThan(0.05)
    }
    // (`CARRIAGE_TABLE=file` writes them down, to tune by.)
    if (process.env.CARRIAGE_TABLE) appendFileSync(process.env.CARRIAGE_TABLE, table.map(r => Object.values(r).join(' | ')).join('\n') + '\n')
  }, 60_000)
})
