// @vitest-environment jsdom
// The Sentinel Prototype's seekers (owner, 2026-12-24): slow homing missiles
// that can only be dodged or blocked; a perfect block takes all of the damage
// and does nothing else (it sends none back and stuns nobody). Played on its
// own AI, the real flight and, for the shield, the real mission.

import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/game/audio/sfx', () => ({ sfx: () => {} }))
vi.mock('@/use/useAds', () => ({ showMidgameAd: async () => {} }))
vi.mock('@/use/useAdGate', () => ({ canShowInterstitial: () => false, markInterstitialShown: () => {} }))
vi.mock('@/use/useCrazyGames', () => ({ triggerHappytime: () => {} }))
vi.mock('@/game/engine/app', () => ({ app: { setMode: () => {}, setWanted: () => {} } }))
vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})

import { Scene } from 'three'
import { generateMap, cellCenter, CELL, type MapData } from '@/game/world/levelGen'
import { createNav } from '@/game/world/nav'
import { createMiniBoss, startMiniBoss, updateMiniBoss } from '@/game/sim/miniBosses'
import {
  SENTINEL_PROTOTYPE, SEEK_GAP, SEEK_LIFE, SEEK_N, SEEK_SPEED, SEEK_TELE, beginSentinel, type SentinelMem
} from '@/game/sim/miniBoss/sentinelPrototype'
import type { MiniBossSpec } from '@/game/sim/miniBoss/types'
import { BLOCK_CUT, CombatSystem, SEEKER_TURN, type CombatHost } from '@/game/sim/combat'
import { Mission, type MissionSetup } from '@/game/sim/mission'
import { PLAYER_R, WALK_SPEED } from '@/game/sim/constants'
import { baseStats } from '@/game/sim/stats'
import { createInput, consumeEdges } from '@/game/engine/input'
import { SECTORS } from '@/game/data/regions'
import { hud } from '@/game/state/hud'
import { mulberry32 } from '@/game/world/rng'
import type { Enemy, Shot, World } from '@/game/sim/world'

const DT = 1 / 60
const noop = (): void => {}
afterEach(() => { vi.restoreAllMocks() })

interface Got { t: number; dmg: number; blockable: boolean; noChip?: boolean }

/** The Sentinel past its entrance in its room, Flux `dist` m off it. */
const arena = (dist: number, reply: 'hit' | 'block' | 'parry' | 'miss' = 'hit', seed = 1) => {
  const map = generateMap({ seed: 4242, rooms: 9, boss: false, challenge: true })
  map.pillars.length = 0
  const ch = map.challenge!
  const room = map.rooms[ch.room]!
  const [cx, cz] = [(room.x0 + room.w / 2) * CELL, (room.z0 + room.h / 2) * CELL]
  const e = createMiniBoss(SENTINEL_PROTOTYPE as MiniBossSpec, 8, cx, cz - Math.min(6, dist / 2), room)
  const got: Got[] = []
  const w = {
    scene: new Scene(), map, nav: createNav(map), time: 0,
    player: { x: cx, z: e.z + dist, yaw: 0, pitch: 0, y: 0 },
    combat: { iframes: 0, slideT: 0, charging: false, charge: 0, hp: 100, maxHp: 100 } as unknown as World['combat'],
    enemies: [e],
    fx: { sparks: noop, emit: noop, orbBurst: noop, flash: noop, riseRing: noop },
    markers: { spawn: noop, lane: noop, aim: noop, keep: noop, release: noop }, shocks: { spawn: noop, spawnLinear: noop },
    stats: { critChance: 0, critMul: 1.5, piercing: false, boltMul: 1, magnetMul: 1, parryBonus: 0, busterDmg: 10, chargeTimeMul: 1 },
    hitStop: 0, onEnemyKilled: noop, onPickup: noop, onPlayerHurt: noop, onPlayerDown: noop, lessonShield: () => false,
    shake: noop, sfx: noop, lobShell: noop, spawnWave: noop, spawnRing: noop, fireOrb: noop,
    hitPlayer: (_s: Enemy | null, dmg: number, o: { blockable: boolean; kind: string; noChip?: boolean }) => {
      if (o.kind === 'shot') got.push({ t: w.time, dmg, blockable: o.blockable, noChip: o.noChip })
      return o.kind === 'shot' ? reply : 'hit'
    }
  } as unknown as World & CombatHost
  const c = new CombatSystem(w)
  const sent: number[] = []
  w.fireSeeker = (...a) => { sent.push(w.time); c.fireSeeker(...a) }
  vi.spyOn(Math, 'random').mockImplementation(mulberry32(seed * 7919 + 17))
  startMiniBoss(e)
  const m = e.challenge!.mem as SentinelMem
  const run = (s: number, each?: () => void): void => {
    for (let i = 0; i < Math.round(s / DT); i++) {
      w.time += DT
      updateMiniBoss(w, e, DT)
      c.update(DT)
      each?.()
    }
  }
  /** One round of seekers, and nothing after it. */
  const launch = (): void => {
    run(3)
    beginSentinel(w, e, m, 'seekers', room)
  }
  const calm = (): void => { if (e.state === 'engage') e.cd = 99 }
  const live = (): Shot[] => c.shots.filter(s => s.active && !!s.seeker)
  return { c, w, e, m, got, sent, run, launch, calm, live, room }
}

describe('the seekers in flight', () => {
  it('come out of its four tubes one by one, up and outwards, after an orange wind-up', () => {
    const a = arena(8, 'miss')
    a.launch()
    expect(a.e.teleRed).toBe(false)
    expect(a.e.teleDur).toBeGreaterThanOrEqual(SEEK_TELE)
    const at: Array<[number, number]> = []
    a.run(SEEK_TELE - 0.05, () => expect(a.live()).toHaveLength(0))
    a.run(SEEK_N * SEEK_GAP + 0.1, () => {
      if (a.sent.length > at.length) {
        const s = a.live().at(-1)!
        at.push([s.px - a.e.x, s.pz - a.e.z])
        expect(s.py).toBeGreaterThan(1.6)
        expect(s.vy).toBeGreaterThan(0)
      }
    })
    expect(a.sent).toHaveLength(SEEK_N)
    for (let i = 1; i < SEEK_N; i++) expect(a.sent[i]! - a.sent[i - 1]!).toBeCloseTo(SEEK_GAP, 1)
    for (let i = 0; i < SEEK_N; i++) for (let j = 0; j < i; j++) expect(Math.hypot(at[i]![0] - at[j]![0], at[i]![1] - at[j]![1])).toBeGreaterThan(0.1)
  })

  it('are slow: Flux walks away from them', () => {
    expect(SEEK_SPEED * 1.15).toBeLessThan(WALK_SPEED * 0.85)
  })

  it.each([2.5, 4, 7, 11])('each finds a Flux who stands %d m off, none circles him', (dist) => {
    const a = arena(dist)
    a.launch()
    a.run(SEEK_TELE + SEEK_LIFE, a.calm)
    expect(a.sent).toHaveLength(SEEK_N)
    expect(a.got).toHaveLength(SEEK_N)
    for (const h of a.got) expect(h.blockable && !h.noChip).toBe(true)
    // One after another: time to raise the shield for each
    for (let i = 1; i < SEEK_N; i++) expect(a.got[i]!.t - a.got[i - 1]!.t).toBeGreaterThan(0.15)
  })

  it('stay in his view as they come: a low arc out of the tubes, never steeply down on him', () => {
    for (const dist of [6, 9, 12]) {
      const a = arena(dist)
      a.launch()
      let steep = 0
      a.run(SEEK_TELE + SEEK_LIFE, () => {
        a.calm()
        for (const s of a.live()) steep = Math.max(steep, Math.atan2(s.y - 1.6, Math.hypot(s.x - a.w.player.x, s.z - a.w.player.z)))
      })
      // (Half of what he sees up and down, held level)
      expect(steep, `${dist} m`).toBeLessThan(0.5)
      vi.restoreAllMocks()
    }
  })

  it('are not shaken off by a sidestep: their turn is tighter than their reach on him', () => {
    expect(SEEK_SPEED * 1.15 / SEEKER_TURN).toBeLessThan(PLAYER_R + 0.28 + 0.2)
    const a = arena(8)
    a.launch()
    // To and fro across their way at a walk, all the while
    a.run(SEEK_TELE + SEEK_LIFE, () => {
      a.calm()
      a.w.player.x += Math.sign(Math.sin(a.w.time * 2.5)) * WALK_SPEED * DT
    })
    expect(a.got.length).toBe(SEEK_N)
  })

  it('can not be shot down', () => {
    const a = arena(9)
    a.launch()
    a.run(SEEK_TELE + 0.5)
    expect(a.live().length).toBeGreaterThan(0)
    for (const s of a.live()) expect(s.destructible).toBe(false)
  })

  it('slid through, one loses him and flies on into a wall', () => {
    const a = arena(7, 'miss')
    ;(a.w.combat as { slideT: number }).slideT = 0.3
    a.launch()
    a.run(SEEK_TELE + 6, a.calm)
    expect(a.got.length).toBeGreaterThanOrEqual(SEEK_N)
    const n = a.got.length
    expect(a.live().every(s => s.lost)).toBe(true)
    a.run(SEEK_LIFE, a.calm)
    expect(a.got).toHaveLength(n)
    expect(a.live()).toHaveLength(0)
  })

  it('meeting him just after another hit, it goes off for nothing instead of hanging in his face', () => {
    const a = arena(7, 'miss')
    a.launch()
    a.run(SEEK_TELE + SEEK_LIFE, a.calm)
    expect(a.got).toHaveLength(SEEK_N)
  })

  it('a perfect block ends it there: nothing flies back, nobody is stunned', () => {
    const a = arena(7, 'parry')
    a.launch()
    a.run(SEEK_TELE + SEEK_LIFE, () => {
      a.calm()
      expect(a.c.shots.some(s => s.active && s.owner === 'player')).toBe(false)
      expect(a.e.state).not.toBe('stun')
    })
    expect(a.got).toHaveLength(SEEK_N)
    expect(a.live()).toHaveLength(0)
    expect(a.e.hp).toBe(a.e.maxHp)
  })

  it('burn out, and go off with their machine', () => {
    const a = arena(8, 'miss')
    a.launch()
    // (He keeps walking away, round the room's middle)
    const mid = { x: a.w.player.x, z: a.w.player.z - 2 }
    a.run(SEEK_TELE + SEEK_N * SEEK_GAP + SEEK_LIFE + 0.2, () => {
      a.calm()
      a.w.player.x = mid.x + Math.sin(a.w.time * 0.9) * 5
      a.w.player.z = mid.z + Math.cos(a.w.time * 0.9) * 5
    })
    expect(a.live()).toHaveLength(0)
    const b = arena(11)
    b.launch()
    b.run(SEEK_TELE + 1)
    expect(b.live().length).toBeGreaterThan(0)
    b.e.state = 'dead'
    b.c.update(DT)
    expect(b.live()).toHaveLength(0)
  })

  it('in its own fight they come among its other two, never a second round while the first can still fly', () => {
    let rounds = 0
    const seen = new Set<string>()
    for (const seed of [1, 2, 3]) {
      const a = arena(7, 'hit', seed)
      const starts: number[] = []
      let was = ''
      a.run(60, () => {
        if (a.e.state === 'tele' && was !== 'tele') { seen.add(a.e.attack); if (a.e.attack === 'seekers') starts.push(a.w.time) }
        was = a.e.state
        expect(a.live().length).toBeLessThanOrEqual(SEEK_N)
      })
      rounds += starts.length
      for (let i = 1; i < starts.length; i++) expect(starts[i]! - starts[i - 1]!).toBeGreaterThan(SEEK_LIFE)
      vi.restoreAllMocks()
    }
    expect(seen).toEqual(new Set(['mortar', 'beam', 'seekers']))
    expect(rounds).toBeGreaterThanOrEqual(6)
  })
})

// ─── The mission's own shield ────────────────────────────────────────────────

const mission = () => {
  const sector = SECTORS[0]!
  const setup: MissionSetup = { sector: sector.id, seed: 1, rooms: 1, boss: false, enemyLevel: 1, encounters: sector.encounters, stats: baseStats() }
  const input = createInput()
  const m = new (Mission as unknown as new (s: MissionSetup, i: typeof input) => Mission)(setup, input)
  const W = 24
  const map = { w: W, h: W, cell: new Uint8Array(W * W).fill(1), pillars: [], room: new Int16Array(W * W), rooms: [] } as unknown as MapData
  const mid = (W / 2) * CELL
  m.map = map
  m.nav = createNav(map)
  m.player = {
    x: mid, z: mid, px: mid, pz: mid, vx: 0, vz: 0, yaw: 0, pitch: 0, path: null, bob: 0, bobAmp: 0,
    y: 0, py: 0, vy: 0, ground: true, ladder: -1, plat: -1, air: 0, safeY: 0, mantle: 0, mx: 0, mz: 0
  }
  m.fx = { emit: noop, sparks: noop, orbBurst: noop } as unknown as Mission['fx']
  ;(m as unknown as { vm: unknown }).vm = { barrier: { impact: noop } }
  ;(m as unknown as { firePellet: () => void }).firePellet = noop
  ;(m as unknown as { activePellets: () => number }).activePellets = () => 0
  hud.phase = 'play'
  const step = (): void => {
    ;(m as unknown as { updatePlayer(dt: number, first: boolean): void }).updatePlayer(DT, true)
    consumeEdges(input)
    m.time += DT
    m.player.x = m.player.z = mid
  }
  const press = (): void => { input.blockHeld = true; input.blockPressed = true }
  const src = { x: mid, z: mid - 6, y: 0, state: 'act', st: 0, stunT: 0, ring: { visible: true }, flash: 0, hp: 500, maxHp: 500, attack: 'seekers', def: { aimY: 1.2 } } as unknown as Enemy
  const c = new CombatSystem(m as unknown as CombatHost)
  /** One seeker at his face; the shield goes up when `up` says so. */
  const fly = (up: (eta: number) => boolean): { hp: number; shots: Shot[] } => {
    const hp = m.combat.hp
    c.fireSeeker(src, mid, 1.2, mid - 5, 0, 0, 1, SEEK_SPEED, SEEK_LIFE, 40)
    let raised = false
    for (let i = 0; i < 400 && c.shots.some(s => s.active && s.owner === 'enemy'); i++) {
      const s = c.shots.find(q => q.active)!
      if (!raised && up((Math.hypot(s.x - mid, s.z - mid) - 0.78) / SEEK_SPEED)) { raised = true; press() }
      step()
      c.update(DT)
    }
    return { hp: hp - m.combat.hp, shots: c.shots.filter(s => s.active) }
  }
  return { m, src, fly }
}

describe('the shield against a seeker', () => {
  it('not raised: all of it; held: a shot\'s share; raised at the last moment: nothing, and nothing goes back', () => {
    const bare = mission().fly(() => false)
    expect(bare.hp).toBeGreaterThan(20)
    const held = mission().fly(() => true)
    expect(held.hp).toBeGreaterThan(0)
    expect(held.hp).toBeLessThanOrEqual(Math.ceil(bare.hp * (1 - BLOCK_CUT)) + 1)
    const p = mission()
    const perfect = p.fly(eta => eta < 0.25)
    expect(perfect.hp).toBe(0)
    for (const r of [bare, held, perfect]) expect(r.shots).toHaveLength(0)
    expect(p.src.state).toBe('act')
    expect(p.src.hp).toBe(500)
  })
})
