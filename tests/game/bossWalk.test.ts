// How a boss walks and takes a hit (models/bossAnim.ts on the real `stepMotion`
// and `updateBoss`): the whole body moves, the planted foot does not, and it
// walks forwards, backwards, sideways and half sideways, always facing Flux.
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/game/fx/markers', async () => {
  const { Mesh, Group } = await import('three')
  return { makeBlobShadow: () => new Mesh(), makeTeleRing: () => new Group(), setTeleRing: () => {} }
})

import { Vector3 } from 'three'
import { createBoss, syncBossVisual, updateBoss, BOSS_WALKS } from '@/game/sim/bosses'
import { stepMotion } from '@/game/sim/enemies'
import { BOSS_GAIT, TAU, frac, newMotion, noteHit } from '@/game/models/motion'
import { newBossAnim, stepBossAnim } from '@/game/models/bossAnim'
import type { BossId } from '@/game/models/bosses'
import { createNav } from '@/game/world/nav'
import type { MapData } from '@/game/world/levelGen'
import type { Enemy, World } from '@/game/sim/world'

const DT = 1 / 60
const IDS: BossId[] = ['blazeMaster', 'frostMaster', 'scrapper']

/** One scripted tick at `vx` (its R side), `vz` (ahead), facing +Z. */
const glide = (e: Enemy, vx: number, vz: number): void => {
  e.px = e.x
  e.pz = e.z
  e.mo.pyaw = e.yaw
  e.anim += DT
  e.x += vx * DT
  e.z += vz * DT
  stepMotion(e, DT)
  stepBossAnim(e.mo.boss!, e, e.mo, 0, 2, e.x, e.z + 6, DT)
  syncBossVisual(e, 1)
  e.root.updateMatrixWorld(true)
}
const stand = (id: BossId): Enemy => {
  const e = createBoss(id, 1, 60, 30, 0)
  e.mo = newMotion(3, 'brute')
  e.mo.boss = newBossAnim(3)
  e.state = 'engage'
  e.yaw = 0
  return e
}
const at = (e: Enemy, bone: string, x = 0, y = 0, z = 0): Vector3 => e.rig.bones[bone]!.localToWorld(new Vector3(x, y, z))

const WAYS: Array<[string, number, number]> = [
  ['forwards', 0, 1], ['backwards', 0, -0.8], ['sideways', 1, 0], ['half sideways in', 0.7, 0.7], ['half sideways out', -0.57, -0.57]
]

describe('a boss walks', () => {
  it.each(IDS.flatMap(id => WAYS.map(w => [id, ...w] as const)))('%s %s: the whole body works, the planted foot stays', (id, _n, sx, fz) => {
    const e = stand(id)
    const v = e.def.speed
    // (Under the ankle their boots turn on.)
    const sole = id === 'scrapper' ? -0.18 : -0.11
    for (let i = 0; i < 90; i++) glide(e, sx * v, fz * v)
    let slip = 0
    let path = 0
    let low = 9
    let high = -9
    let prev: { leg: string; p: Vector3 } | null = null
    const range = (o: [number, number], x: number): void => { o[0] = Math.min(o[0], x); o[1] = Math.max(o[1], x) }
    const pelvis: [number, number] = [9, -9]
    const hipY: [number, number] = [9, -9]
    const armL: [number, number] = [9, -9]
    for (let i = 0; i < 180; i++) {
      glide(e, sx * v, fz * v)
      path += Math.hypot(sx, fz) * v * DT
      const u = frac(e.mo.phase / TAU)
      const name = u < BOSS_GAIT[id]!.beta ? 'footL' : 'footR'
      const p = at(e, name, 0, sole)
      if (prev?.leg === name) slip += Math.hypot(p.x - prev.p.x, p.z - prev.p.z)
      prev = { leg: name, p }
      low = Math.min(low, p.y)
      high = Math.max(high, p.y)
      const l = at(e, 'hipL')
      const r = at(e, 'hipR')
      range(pelvis, Math.atan2(l.z - r.z, r.x - l.x))
      range(hipY, at(e, 'hips').y)
      range(armL, at(e, 'elbowL').z - at(e, 'shoulderL').z)
    }
    expect(slip / path, 'slip').toBeLessThan(0.06)
    // On the floor, not through it and not over it
    expect(low, 'sole').toBeGreaterThan(-0.03)
    expect(high, 'sole').toBeLessThan(id === 'scrapper' ? 0.08 : 0.07)
    expect(hipY[1] - hipY[0], 'bob').toBeGreaterThan(0.02)
    if (fz) {
      expect(pelvis[1] - pelvis[0], 'the hips turn').toBeGreaterThan(0.15)
      expect(armL[1] - armL[0], 'the arms swing').toBeGreaterThan(0.08)
    }
  })
})

const arena = (e: Enemy, px: number, pz: number): World => {
  const W = 40
  const map = { w: W, h: W, cell: new Uint8Array(W * W).fill(1), pillars: [], room: new Int16Array(W * W), rooms: [] } as unknown as MapData
  const noop = (): void => {}
  return {
    map, nav: createNav(map), time: 0, player: { x: px, z: pz, yaw: Math.PI, pitch: 0 }, combat: { iframes: 1e9 }, enemies: [e],
    fx: { sparks: noop, emit: noop, orbBurst: noop, riseRing: noop }, markers: { spawn: noop, lane: noop, aim: noop, keep: noop }, shocks: { spawn: noop },
    hitPlayer: () => 'miss', shake: noop, sfx: noop
  } as unknown as World
}

describe('a boss on its feet', () => {
  it('walks in, backs off, circles and goes half sideways, inside its band, facing Flux', () => {
    for (const id of IDS) {
      const e = stand(id)
      const w = arena(e, 60, 37)
      e.cd = 1e9
      const seen = new Set<string>()
      let out = 0
      for (let i = 0; i < 60 * 60; i++) {
        updateBoss(w, e, DT, null)
        const m = e.mo
        if (m.walk < 0.5 || Math.hypot(m.fwd, m.side) < 0.9) continue
        const f = m.fwd > 0.85 ? 'in' : m.fwd < -0.85 ? 'off' : Math.abs(m.fwd) < 0.35 ? 'round' : m.fwd > 0 ? 'half in' : 'half off'
        seen.add(f + (Math.abs(m.side) > 0.5 ? (m.side > 0 ? ' R' : ' L') : ''))
        const d = Math.hypot(w.player.x - e.x, w.player.z - e.z)
        const [lo, hi] = [4, 9]
        if (d < lo - 0.8 || d > hi + 0.8) out++
      }
      for (const s of ['in', 'off', 'round R', 'round L', 'half in R', 'half in L', 'half off R', 'half off L']) expect([...seen], id).toContain(s)
      expect(out, `${id} out of its band`).toBe(0)
    }
    expect(BOSS_WALKS.length).toBe(5)
  })

  it('presses in when an attack is due that does not reach', () => {
    const e = stand('frostMaster')
    const w = arena(e, 60, 38.5)
    e.def = { ...e.def, patterns: [], patterns2: [] } as typeof e.def
    e.cd = 0
    for (let i = 0; i < 60 * 3; i++) updateBoss(w, e, DT, null)
    expect(Math.hypot(w.player.x - e.x, w.player.z - e.z)).toBeLessThan(6)
  })
})

describe('a boss takes a hit', () => {
  /** Hit from (side, ahead): how far the head went, over the next half second. */
  const struck = (side: number, ahead: number, k: number, state = 'engage'): { x: number; z: number; feet: number } => {
    const e = stand('frostMaster')
    for (let i = 0; i < 40; i++) glide(e, 0, 0)
    e.state = state as Enemy['state']
    const head = at(e, 'head', 0, 0.3)
    const sole = [at(e, 'footL', 0, -0.11), at(e, 'footR', 0, -0.11)]
    noteHit(e.mo, e.anim, k, e.x, e.z, 0, e.x + side * 5, e.z + ahead * 5, false)
    const out = { x: 0, z: 0, feet: 0 }
    for (let i = 0; i < 30; i++) {
      glide(e, 0, 0)
      const h = at(e, 'head', 0, 0.3)
      if (Math.abs(h.x - head.x) > Math.abs(out.x)) out.x = h.x - head.x
      if (Math.abs(h.z - head.z) > Math.abs(out.z)) out.z = h.z - head.z
      const s = [at(e, 'footL', 0, -0.11), at(e, 'footR', 0, -0.11)]
      out.feet = Math.max(out.feet, Math.min(...s.map((q, j) => Math.hypot(q.x - sole[j]!.x, q.z - sole[j]!.z))))
    }
    return out
  }

  it('is thrown the way the shot flew, harder by a harder hit, over a foot that stays', () => {
    const front = struck(0, 1, 1)
    expect(front.z).toBeLessThan(-0.15)
    expect(struck(0, -1, 1).z).toBeGreaterThan(0.15)
    expect(struck(1, 0, 1).x).toBeLessThan(-0.1)
    expect(struck(-1, 0, 1).x).toBeGreaterThan(0.1)
    expect(Math.abs(struck(0, 1, 0.3).z)).toBeLessThan(Math.abs(front.z) * 0.75)
    expect(front.feet).toBeLessThan(0.06)
  })

  it('a shove slides the drawn body there instead of jumping', () => {
    const e = stand('blazeMaster')
    for (let i = 0; i < 20; i++) glide(e, 0, 0)
    const z0 = e.root.position.z
    noteHit(e.mo, e.anim, 1, e.x, e.z, 0, e.x, e.z + 5, false)
    e.z -= 0.35
    syncBossVisual(e, 1)
    let z = e.root.position.z
    expect(z).toBeCloseTo(z0, 5)
    for (let i = 0; i < 40; i++) {
      glide(e, 0, 0)
      expect(Math.abs(e.root.position.z - z)).toBeLessThan(0.08)
      z = e.root.position.z
    }
    expect(z).toBeCloseTo(e.z, 2)
  })
})
