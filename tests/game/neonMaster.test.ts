// @vitest-environment jsdom
// The Neon Master as a melee fighter (owner, 2026-12-23): no homing missiles
// and no charged blast. A lunge in two full turns with his blades out, a dash
// down a line (four times the Scrapper's whirlwind, spinning twice as fast),
// and five seconds of darkness in which two harmless copies of him go for Flux
// while he winds up.

import { describe, expect, it, vi } from 'vitest'

vi.mock('@/game/audio/sfx', () => ({ sfx: () => {} }))
vi.mock('@/game/fx/markers', async (orig) => {
  const { Mesh, Group } = await import('three')
  return { ...(await orig<object>()), makeBlobShadow: () => new Mesh(), makeTeleRing: () => new Group(), setTeleRing: () => {} }
})

import { Mesh, Scene } from 'three'
import { createBoss, startBossAttack, startBossIntro, updateBoss, DASH_SPIN, DASH_V, LUNGE_T } from '@/game/sim/bosses'
import { SHADOW_DARK, SHADOW_S, ShadowCopies } from '@/game/sim/shadowCopies'
import { BLADE_OUT, NEON_REACH, NeonWave, SLASH_S, neonBars } from '@/game/fx/neonWave'
import { PLAYER_R } from '@/game/sim/constants'
import { BOSSES } from '@/game/data/bosses'
import { createNav } from '@/game/world/nav'
import type { MapData } from '@/game/world/levelGen'
import type { Enemy, World } from '@/game/sim/world'

const DT = 1 / 60
const noop = (): void => {}

const setup = (dist: number, reply: 'hit' | 'parry' = 'hit', wall = false) => {
  const W = 40
  const cell = new Uint8Array(W * W).fill(1)
  // A wall across the arena at z 39
  if (wall) for (let i = 0; i < W; i++) cell[13 * W + i] = 0
  const map = { w: W, h: W, cell, pillars: [], room: new Int16Array(W * W), rooms: [], navBlock: new Uint8Array(W * W) } as unknown as MapData
  const e = createBoss('neonMaster', 3, 60, 30, 0)
  const hits: Array<{ attack: string; blockable: boolean }> = []
  const missiles: number[] = []
  const w = {
    scene: new Scene(), map, nav: createNav(map), time: 0,
    player: { x: 60, z: 30 + dist, yaw: Math.PI, pitch: 0, y: 0 },
    combat: { iframes: 0, charging: false, charge: 0, hp: 100, maxHp: 100 } as unknown as World['combat'],
    enemies: [e], fx: { sparks: noop, emit: noop, orbBurst: noop, flash: noop, riseRing: noop },
    markers: { spawn: noop, lane: noop, aim: noop, keep: noop }, shocks: { spawn: noop, spawnLinear: noop }, stats: { chargeTimeMul: 1 },
    hitStop: 0, shake: noop, sfx: noop, pull: noop, addEnemy: noop, skyFlash: noop,
    fireEnemyShot: noop, fireOrb: noop, lobShell: noop, spawnWave: noop, spawnRing: noop, fireMissile: () => { missiles.push(1) },
    hitPlayer: (_s: Enemy | null, _d: number, o: { blockable: boolean }) => { hits.push({ attack: e.attack, blockable: o.blockable }); return reply }
  } as unknown as World
  w.neon = new NeonWave()
  w.shadows = new ShadowCopies('neonMaster')
  startBossIntro(e)
  e.state = 'engage'
  e.cd = 99
  return { w, e, hits, missiles }
}
const run = (w: World, e: Enemy, s: number, each?: () => void): void => {
  for (let i = 0; i < Math.round(s / DT); i++) {
    w.time += DT
    updateBoss(w, e, DT, null)
    w.neon!.update(DT, w.fx)
    w.shadows!.update(w, DT)
    each?.()
  }
}
/** What each tick of the attack's act did. */
const acted = (dist: number, attack: string, o: { reply?: 'hit' | 'parry'; wall?: boolean; each?: (w: World, e: Enemy) => void } = {}) => {
  const s = setup(dist, o.reply, o.wall)
  const track: Array<{ x: number; z: number; yaw: number; st: number }> = []
  startBossAttack(s.w, s.e, attack)
  run(s.w, s.e, 2.4, () => {
    if (s.e.state === 'act') track.push({ x: s.e.x, z: s.e.z, yaw: s.e.yaw, st: s.e.st })
    o.each?.(s.w, s.e)
  })
  return { ...s, track }
}

describe('the lunge', () => {
  it('two full turns on the way in, blades out, and he ends facing Flux at arm\'s length', () => {
    const { track, hits } = acted(6, 'spinLunge')
    const spin = track.filter(t => t.st < LUNGE_T - DT / 2)
    const turned = spin.at(-1)!.yaw - spin[0]!.yaw
    // (the first tick is already part of the first turn)
    expect(turned).toBeGreaterThan(Math.PI * 4 * 0.9)
    expect(turned).toBeLessThan(Math.PI * 4 * 1.05)
    const end = track.at(-1)!
    expect(Math.hypot(end.x - 60, end.z - 36)).toBeLessThan(2)
    expect(Math.abs(Math.sin(end.yaw / 2))).toBeLessThan(0.05)
    expect(hits).toEqual([{ attack: 'spinLunge', blockable: true }])
  })

  it('from its whole reach it gets there; one who has gone is not hit', () => {
    expect(acted(8.5, 'spinLunge').hits).toHaveLength(1)
    const gone = acted(5, 'spinLunge', { each: (w, e) => { if (e.state === 'act') w.player.x = 60 + 9 } })
    expect(gone.hits).toHaveLength(0)
  })
})

describe('the whirlwind dash', () => {
  it('runs a straight line at four times the Scrapper\'s whirlwind, spinning twice as fast', () => {
    expect(DASH_V).toBe(22)
    expect(DASH_SPIN).toBe(32)
    const { track } = acted(6, 'whirlwindDash')
    const go = track.filter((t, i) => i > 0 && Math.hypot(t.x - track[i - 1]!.x, t.z - track[i - 1]!.z) > 0.01)
    expect(go.length).toBeGreaterThan(20)
    for (const t of go) expect(Math.abs(t.x - 60)).toBeLessThan(0.05)
    expect((go[10]!.z - go[0]!.z) / (10 * DT)).toBeCloseTo(DASH_V, 1)
    expect((go[10]!.yaw - go[0]!.yaw) / (10 * DT)).toBeCloseTo(DASH_SPIN, 1)
    // Through him and out the other side
    expect(go.at(-1)!.z).toBeGreaterThan(36 + 3)
  })

  it('cuts once on its line, and only within his blades of it', () => {
    expect(acted(6, 'whirlwindDash').hits).toEqual([{ attack: 'whirlwindDash', blockable: false }])
    // The line is fixed for the last of the wind-up: a step aside then is enough
    const aside = (by: number) => acted(6, 'whirlwindDash', { each: (w, e) => { if (e.state === 'act' || e.st > e.teleDur - 0.15) w.player.x = 60 + by } }).hits.length
    expect(aside(BLADE_OUT + PLAYER_R + 0.2)).toBe(0)
    expect(aside(BLADE_OUT)).toBe(1)
  })

  it('shows its line on the floor through the wind-up, and it is the line he takes', () => {
    const s = setup(6)
    const lane = vi.spyOn(s.w.neon!, 'lane')
    startBossAttack(s.w, s.e, 'whirlwindDash')
    run(s.w, s.e, 0.8)
    expect(lane.mock.calls.length).toBeGreaterThan(30)
    const [, , yaw, long, wide, due] = lane.mock.calls.at(-1)!
    expect(yaw).toBeCloseTo(0, 3)
    expect(long).toBeCloseTo(10.5, 0)
    expect(wide).toBe(BLADE_OUT)
    expect(due).toBeGreaterThan(0.9)
  })

  it('into a wall he is dizzy', () => {
    const { w, e } = setup(6, 'hit', true)
    startBossAttack(w, e, 'whirlwindDash')
    let dizzy = false
    run(w, e, 1.6, () => { dizzy ||= e.state === 'stun' })
    expect(dizzy).toBe(true)
  })
})

describe('the shadow copies', () => {
  it('five seconds of darkness, two copies at his throat that never hurt him, then the light is back', () => {
    const { w, e, hits } = setup(5)
    startBossAttack(w, e, 'shadowCopies')
    const cuts = vi.spyOn(w.neon!, 'slash')
    let dark = 0
    let most = 0
    let near = 0
    let struckBefore = -1
    e.cd = 0
    run(w, e, 7.5, () => {
      if (w.shadows!.dark > 0) dark += DT
      most = Math.max(most, w.shadows!.dark)
      if (w.shadows!.active && w.shadows!.at.every(c => Math.hypot(c.x - w.player.x, c.z - w.player.z) < 3)) near += DT
      if (hits.length && struckBefore < 0) struckBefore = cuts.mock.calls.length
    })
    expect(dark).toBeGreaterThan(SHADOW_S - 0.1)
    expect(dark).toBeLessThan(SHADOW_S + 0.1)
    expect(most).toBeCloseTo(SHADOW_DARK, 2)
    expect(near).toBeGreaterThan(3)
    expect(cuts.mock.calls.length).toBeGreaterThan(5)
    // Whatever hit Flux was his own attack: by then the copies had cut at him in vain
    for (const h of hits) expect(['whirlwindDash', 'spinLunge', 'dashSlash']).toContain(h.attack)
    expect(struckBefore).not.toBe(0)
    expect(w.shadows!.active).toBe(false)
    expect(w.shadows!.root.visible).toBe(false)
  })

  it('are no enemies: nothing to aim at, nothing to hit', () => {
    const { w, e } = setup(5)
    startBossAttack(w, e, 'shadowCopies')
    run(w, e, 1.5)
    expect(w.shadows!.active).toBe(true)
    expect(w.enemies).toEqual([e])
  })

  it('he himself stands off meanwhile and comes out of the dark with a dash, the lunge or (below half) the afterimages', () => {
    const picks = new Set<string>()
    for (const phase2 of [false, true]) {
      for (let k = 0; k < 24; k++) {
        const { w, e } = setup(5)
        e.phase2 = phase2
        e.newSeen = true
        startBossAttack(w, e, 'shadowCopies')
        let at = -1
        let off = 9
        run(w, e, 5, () => {
          if (at < 0 && e.state === 'engage') off = Math.min(off, Math.hypot(e.x - w.player.x, e.z - w.player.z))
          if (at < 0 && e.state === 'tele' && e.attack !== 'shadowCopies') {
            at = w.time
            picks.add(`${phase2 ? 2 : 1} ${e.attack}`)
          }
        })
        expect(at, 'he strikes while it is dark').toBeGreaterThan(1)
        expect(at).toBeLessThan(0.6 + SHADOW_S)
        expect(off).toBeGreaterThan(4.5)
      }
    }
    expect([...picks].sort()).toEqual(['1 spinLunge', '1 whirlwindDash', '2 afterimage', '2 spinLunge', '2 whirlwindDash'])
  })

  it('beaten in the dark, the lights come up at once', () => {
    const { w, e } = setup(5)
    startBossAttack(w, e, 'shadowCopies')
    run(w, e, 2)
    e.state = 'dead'
    run(w, e, 0.5)
    expect(w.shadows!.active).toBe(false)
    expect(w.shadows!.dark).toBe(0)
  })
})

describe('how he fights', () => {
  const fight = (keepAway: number | null) => {
    const { w, e, missiles } = setup(4)
    e.cd = 0
    const seen: Array<{ id: string; at: number }> = []
    let gap = 0
    let n = 0
    for (let i = 0; i < 200 / DT; i++) {
      const was = e.state
      w.time += DT
      updateBoss(w, e, DT, null)
      if (keepAway) {
        w.player.x = 60
        w.player.z = e.z + keepAway
      }
      if (was !== 'tele' && e.state === 'tele') seen.push({ id: e.attack, at: w.time })
      if (e.state === 'stun') e.state = 'engage'
      if (e.state === 'engage' && !keepAway) {
        gap += Math.hypot(w.player.x - e.x, w.player.z - e.z)
        n++
      }
    }
    return { seen, missiles, gap: gap / Math.max(1, n) }
  }

  it('sticks to Flux and cuts: no missiles, no blast, hardly a throw', () => {
    const { seen, missiles, gap } = fight(null)
    const share = (...ids: string[]): number => seen.filter(s => ids.includes(s.id)).length / seen.length
    expect(seen.length).toBeGreaterThan(40)
    expect(missiles).toHaveLength(0)
    expect(share('homingSalvo', 'chargedBlast')).toBe(0)
    expect(share('spinLunge', 'whirlwindDash', 'dashSlash')).toBeGreaterThan(0.6)
    expect(share('bladeBoomerang', 'neonVolley')).toBeLessThan(0.2)
    expect(gap).toBeLessThan(5)
    expect(BOSSES.neonMaster.range[1]).toBeLessThanOrEqual(4)
    // The dark is an event, not a state
    const dark = seen.filter(s => s.id === 'shadowCopies').map(s => s.at)
    expect(dark.length).toBeGreaterThan(2)
    for (let i = 1; i < dark.length; i++) expect(dark[i]! - dark[i - 1]!).toBeGreaterThanOrEqual(16)
  })

  it('throws after one who keeps away', () => {
    const { seen } = fight(7)
    expect(seen.some(s => s.id === 'bladeBoomerang')).toBe(true)
    expect(seen.some(s => s.id === 'neonVolley')).toBe(true)
  })
})

describe('his light', () => {
  const emit = vi.fn()

  it('reaches as far as every ring he sends, with bars standing wherever it passes', () => {
    expect(NEON_REACH).toBeGreaterThan(12)
    for (const gap of [0.95, 1.3]) {
      const bars = neonBars(gap)
      for (let r = 2; r < NEON_REACH - 1; r++) {
        for (let k = 0; k < 24; k++) {
          const a = (k / 24) * Math.PI * 2
          expect(Math.min(...bars.map(b => Math.hypot(b.x - Math.sin(a) * r, b.z - Math.cos(a) * r)))).toBeLessThan(1.1)
        }
      }
    }
  })

  it('stays cheap, and nothing of it is drawn once it falls silent', () => {
    const n = new NeonWave()
    const drawn = (): number => [...n.root.children, n.blades].filter(c => c.visible).length
    expect(drawn()).toBe(0)
    n.cast(0, 0, 12, 10)
    let tris = 0
    n.root.children.find(c => c.visible)!.traverse(o => { const g = (o as Mesh).geometry; if (g) tris += (g.index?.count ?? g.attributes.position!.count) / 3 })
    expect(tris).toBeLessThan(12000)
    const a = {}
    for (let i = 0; i < 12; i++) {
      n.spin()
      n.lane(0, 0, 0, 10, BLADE_OUT, 0.5)
      n.fence(a, 0, i * 0.1, 0, 1, 1)
      n.update(DT, { emit })
    }
    n.slash(0, 1, 0, 0, 1)
    expect([n.spun, n.marked, n.fenced, n.slashes]).toEqual([1, 1, 1, 1])
    for (let i = 0; i < (SLASH_S + 2) / DT; i++) n.update(DT, { emit })
    expect([n.spun, n.marked, n.fenced, n.slashes]).toEqual([0, 0, 0, 0])
    expect(drawn()).toBe(0)
  })
})
