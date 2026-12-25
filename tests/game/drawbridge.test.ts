// @vitest-environment jsdom
// The cliff hall's drawbridges (#215) over a pit nine metres wide: the Hardhat
// falls and the two tower decks slide out, the Guardroid too and the middle
// one does, at floor level; only then are they floor. No drone, no arrow over
// one (3.0.5). A resumed stage that had them out has them out again.

import { describe, expect, it, vi } from 'vitest'

vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), levelAtlas: () => new Texture(), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})
import { Group } from 'three'
import { generateWakeUpCall } from '@/game/world/stages/tutorial'
import { createNav, floorAt } from '@/game/world/nav'
import { CELL } from '@/game/world/levelGen'
import { THEMES } from '@/game/world/themes'
import { DrawbridgeFeature, OUT_TIME } from '@/game/sim/stages/drawbridge'
import type { ClimbBody, ClimbHost } from '@/game/sim/climb'
import type { Enemy } from '@/game/sim/world'

const rig = () => {
  const map = generateWakeUpCall(1)
  const nav = createNav(map)
  const spawned: Enemy[] = []
  const room = map.terrain!.drawbridges![0]!.room
  const foe = (kind: string, o: Partial<Enemy> = {}): Enemy => ({ kind, room, state: 'idle', ...o }) as unknown as Enemy
  const hat = foe('hardhat', { opensBridge: true })
  const brute = foe('brute')
  const enemies: Enemy[] = [hat, brute]
  const said: string[] = []
  const props = new Group()
  const host = {
    nav, map, theme: THEMES.scrapyard, enemyLevel: 1, enemies,
    fx: { riseRing: vi.fn(), sparks: vi.fn(), emit: vi.fn() },
    sfx: vi.fn(), shake: vi.fn(), propParent: () => props,
    addEnemy: (e: Enemy) => { spawned.push(e) },
    say: (l: string) => { said.push(l) }
  } as unknown as ClimbHost
  const feat = new DrawbridgeFeature(host, map.terrain!)
  const body = { x: 0, y: 0, z: 0 } as unknown as ClimbBody
  const run = (seconds: number, playing = true) => { for (let t = 0; t < seconds; t += 0.05) feat.update(0.05, t, body, playing) }
  return { map, nav, feat, spawned, enemies, foe, hat, brute, room, said, host, body, run, props }
}

/** The towers' two decks (not the middle one, which waits for both machines). */
const decks = (r: ReturnType<typeof rig>) => r.feat.bridges.filter(b => b.group >= 0)
const middle = (r: ReturnType<typeof rig>) => r.feat.bridges.find(b => b.group < 0)!
const mid = (r: ReturnType<typeof rig>, b = middle(r)) => floorAt(r.nav, (b.def.i + 1.5) * CELL, (b.def.j + 0.5) * CELL)
const stand = (r: ReturnType<typeof rig>, x: number, z: number) => Object.assign(r.body as unknown as { x: number; y: number; z: number }, { x, y: 0, z })

describe('the drawbridges', () => {
  it('start folded: the pit is a pit, and nothing but the hall\'s own two machines is in it', () => {
    const r = rig()
    expect(r.feat.bridges).toHaveLength(3)
    r.run(3)
    expect(r.spawned).toHaveLength(0)
    for (const b of r.feat.bridges) {
      expect(b.p).toBe(0)
      expect(mid(r, b)).toBeLessThan(0)
    }
    // No arrow either: the kick's come with the tower decks.
    expect(r.feat.kicks.every(k => !k.arrow.root.visible)).toBe(true)
  })

  it('the Hardhat\'s fall slides both tower decks out (and only then are they floor)', () => {
    const r = rig()
    r.run(0.5)
    r.hat.state = 'dead'
    r.run(OUT_TIME * 0.5)
    for (const b of decks(r)) {
      expect(b.p).toBeGreaterThan(0.3)
      expect(b.p).toBeLessThan(1)
      expect(mid(r, b)).toBeLessThan(0)
    }
    r.run(OUT_TIME)
    for (const b of decks(r)) {
      expect(b.p).toBe(1)
      for (let n = 0; n < b.def.n; n++) expect(floorAt(r.nav, (b.def.i + n + 0.5) * CELL, (b.def.j + 0.5) * CELL)).toBeCloseTo(b.def.y, 5)
    }
    // The middle one waits for the Guardroid.
    expect(middle(r).p).toBe(0)
  })

  it.each([['the Hardhat first', 0], ['the Guardroid first', 1]] as const)('the Hardhat and the Guardroid down bring the middle deck out, %s', (_, first) => {
    const r = rig()
    // Things that never hold it back: another room's machine, a spy cam, a
    // bonus, an optional one, a target held in the air.
    r.enemies.push(r.foe('trooper', { room: r.room - 1 }), r.foe('heli', { spyCam: true }), r.foe('heli', { bonus: true }), r.foe('heli', { optional: true }), r.foe('heli', { fixture: true }))
    r.run(0.5)
    const order = first ? [r.brute, r.hat] : [r.hat, r.brute]
    order[0]!.state = 'dead'
    r.run(OUT_TIME + 1)
    expect(middle(r).p).toBe(0)
    expect(mid(r)).toBeLessThan(0)
    order[1]!.state = 'dead'
    r.run(OUT_TIME * 0.5)
    expect(middle(r).p).toBeGreaterThan(0)
    expect(mid(r)).toBeLessThan(0)
    r.run(OUT_TIME)
    expect(middle(r).p).toBe(1)
    expect(middle(r).def.y).toBe(0)
    for (let n = 0; n < 3; n++) expect(floorAt(r.nav, (middle(r).def.i + n + 0.5) * CELL, (middle(r).def.j + 0.5) * CELL)).toBeCloseTo(0, 5)
    // No climb needed: the kick arrows stand down.
    expect(r.feat.kicks.every(k => !k.arrow.root.visible)).toBe(true)
  })

  it('the objective names the two machines until the middle deck is out, in the hall only', () => {
    const r = rig()
    const b = middle(r).def
    stand(r, (b.i - 2 + 0.5) * CELL, (b.j + 0.5) * CELL)
    r.run(0.5)
    expect(r.feat.objective(r.body)).toBe('bridge')
    r.hat.state = 'dead'
    r.run(OUT_TIME + 0.5)
    expect(r.feat.objective(r.body)).toBe('bridge')
    r.brute.state = 'dead'
    r.run(OUT_TIME + 0.5)
    expect(r.feat.objective(r.body)).toBeNull()
    const a = rig()
    stand(a, CELL, CELL)
    expect(a.feat.objective(a.body)).toBeNull()
  })

  it('nothing comes out before play begins (the machines are still being made)', () => {
    const r = rig()
    r.enemies.length = 0
    r.run(1, false)
    for (const b of r.feat.bridges) expect(b.p).toBe(0)
  })

  it('a resumed stage keeps its bridges out, and never locks a player in', () => {
    const a = rig()
    a.run(0.5)
    a.hat.state = a.brute.state = 'dead'
    a.run(OUT_TIME + 0.5)
    const b = rig()
    b.feat.restore(JSON.parse(JSON.stringify(a.feat.save())))
    for (const x of b.feat.bridges) {
      expect(x.p).toBe(1)
      expect(mid(b, x)).toBeCloseTo(x.def.y, 5)
    }
    // Neither down yet: folded.
    const c = rig()
    c.run(0.5)
    const d = rig()
    d.feat.restore(JSON.parse(JSON.stringify(c.feat.save())))
    d.run(0.5)
    for (const x of d.feat.bridges) expect(x.p).toBe(0)
    // A save from before (both machines gone, the old drone still up): out.
    const e = rig()
    e.enemies.length = 0
    e.feat.restore({ down: [0], cues: [0], clear: [0, 0, 0] })
    e.run(OUT_TIME + 0.5)
    for (const x of e.feat.bridges) expect(x.p).toBe(1)
  })

  it('Atlas says her line once, at the foot of the first tower, and not once the decks are out', () => {
    const r = rig()
    const first = r.feat.bridges[0]!
    stand(r, first.x - 2.5 * CELL, first.z)
    r.run(1)
    expect(r.said).toEqual(['hint.scrapyard.bridge'])
    const late = rig()
    late.hat.state = 'dead'
    late.run(OUT_TIME + 0.5)
    stand(late, first.x - 2.5 * CELL, first.z)
    late.run(1)
    expect(late.said).not.toContain('hint.scrapyard.bridge')
  })
})
