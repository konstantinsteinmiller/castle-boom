// @vitest-environment jsdom
// The Drill Master behind the drill on his helmet (owner, 2026-12-23): to
// burrow he hops, tips over and bores himself head first into the floor,
// turning fast, and comes up the same way; a hole with the earth round it
// stays at both ends and slowly fades. In place of his charge and his charged
// blast he flies at Flux drill first, turning about his own length.

import { describe, expect, it, vi } from 'vitest'

vi.mock('@/game/audio/sfx', () => ({ sfx: () => {} }))
vi.mock('@/game/fx/markers', async (orig) => {
  const { Mesh, Group } = await import('three')
  return { ...(await orig<object>()), makeBlobShadow: () => new Mesh(), makeTeleRing: () => new Group(), setTeleRing: () => {} }
})

import { Scene, Vector3 } from 'three'
import { bossSpecial, createBoss, startBossAttack, startBossIntro, syncBossVisual, updateBoss, BORE_TIP } from '@/game/sim/bosses'
import { BORE_SPIN, DIG_AT, HOP_AT } from '@/game/models/bossAnim'
import { DRILL_REACH, DrillWave, HOLE_FADE, HOLE_S, drillFeet } from '@/game/fx/drillWave'
import { weakSpotAt } from '@/game/data/weakspots'
import { PLAYER_R } from '@/game/sim/constants'
import { BOSSES } from '@/game/data/bosses'
import { createNav } from '@/game/world/nav'
import type { MapData } from '@/game/world/levelGen'
import type { Enemy, World } from '@/game/sim/world'

const DT = 1 / 60
const noop = (): void => {}

const setup = (dist: number, reply: 'hit' | 'parry' | 'miss' = 'hit', wall = false) => {
  const W = 40
  const cell = new Uint8Array(W * W).fill(1)
  // A wall across the arena at z 39
  if (wall) for (let i = 0; i < W; i++) cell[13 * W + i] = 0
  const map = { w: W, h: W, cell, pillars: [], room: new Int16Array(W * W), rooms: [], navBlock: new Uint8Array(W * W) } as unknown as MapData
  const e = createBoss('drillMaster', 3, 60, 30, 0)
  const hits: Array<{ attack: string; blockable: boolean; parryable?: boolean }> = []
  const marks: Array<[number, number]> = []
  const w = {
    scene: new Scene(), map, nav: createNav(map), time: 0,
    player: { x: 60, z: 30 + dist, yaw: Math.PI, pitch: 0, y: 0 },
    combat: { iframes: 0, charging: false, charge: 0, hp: 100, maxHp: 100 } as unknown as World['combat'],
    enemies: [e], fx: { sparks: noop, emit: noop, orbBurst: noop, flash: noop, riseRing: noop },
    markers: { spawn: (x: number, z: number) => { marks.push([x, z]) }, aim: noop, keep: noop }, shocks: { spawn: noop, spawnLinear: noop }, stats: { chargeTimeMul: 1 },
    hitStop: 0, shake: noop, sfx: noop, pull: noop, addEnemy: noop, skyFlash: noop,
    fireEnemyShot: noop, fireOrb: noop, lobShell: noop, spawnWave: noop, spawnRing: noop, fireMissile: noop,
    hitPlayer: (_s: Enemy | null, _d: number, o: { blockable: boolean; parryable?: boolean }) => { hits.push({ attack: e.attack, blockable: o.blockable, parryable: o.parryable }); return reply }
  } as unknown as World
  w.drill = new DrillWave()
  startBossIntro(e)
  e.state = 'engage'
  e.y = e.py = 0
  e.cd = 99
  return { w, e, hits, marks, drill: w.drill }
}
type Run = ReturnType<typeof setup>
const run = (s: Run, secs: number, each?: () => void): void => {
  for (let i = 0; i < Math.round(secs / DT); i++) {
    s.w.time += DT
    // (Nothing after the attack that is looked at)
    s.e.cd = 99
    updateBoss(s.w, s.e, DT, null)
    s.drill.update(DT, s.w.fx)
    syncBossVisual(s.e, 1)
    each?.()
  }
}
/** Where the tip of his drill and his soles are drawn (m over the floor, and ahead of his middle). */
const ends = (e: Enemy) => {
  e.root.updateMatrixWorld(true)
  const at = (y: number) => new Vector3(0, y, 0).applyMatrix4(e.rig.root.matrixWorld)
  const tip = at(e.rig.height + (e.rig.crown ?? 0))
  const sole = at(0)
  return { tip: tip.y, sole: sole.y, ahead: Math.hypot(tip.x - e.x, tip.z - e.z) }
}

describe('the head-first burrow', () => {
  it('he hops, tips over, and goes into the floor drill first, turning fast; the telegraph ends with him gone', () => {
    for (const attack of ['burrow', 'decoyBurrow']) {
      const s = setup(6)
      startBossAttack(s.w, s.e, attack)
      let high = 0
      let turned = 0
      let was = 0
      const at: Record<string, ReturnType<typeof ends>> = {}
      const long = s.e.teleDur
      run(s, long, () => {
        if (s.e.state !== 'tele') return
        const q = ends(s.e)
        const k = s.e.st / long
        high = Math.max(high, Math.min(q.tip, q.sole))
        if (k > DIG_AT) turned += s.e.mo.boss!.roll - was
        was = s.e.mo.boss!.roll
        if (k > DIG_AT - 0.02 && !at.dig) at.dig = q
        if (k > 0.98) at.end = q
      })
      expect(high, attack).toBeGreaterThan(0.2)
      // Upside down with the drill on the floor as it begins to bite
      expect(at.dig!.sole - at.dig!.tip, attack).toBeGreaterThan(2)
      expect(Math.abs(at.dig!.tip), attack).toBeLessThan(0.3)
      expect(at.end!.sole, attack).toBeLessThan(0.25)
      expect(turned / (long * (1 - DIG_AT)), attack).toBeGreaterThan(BORE_SPIN * 0.9)
      expect(HOP_AT).toBeGreaterThan(0.2)
    }
  })

  it('he bursts up where the ring on the floor is, drill first, and stands again', () => {
    for (const away of [0, 7]) {
      const s = setup(9)
      startBossAttack(s.w, s.e, 'burrow')
      let up = 0
      let out: [number, number] | null = null
      let buried = false
      run(s, 4, () => {
        // Flux runs once the ring is there
        if (s.marks.length) s.w.player.x = 60 + away
        if (s.e.buried) buried = true
        else if (buried && !out) out = [s.e.x, s.e.z]
        if (out && s.e.state === 'act') {
          const q = ends(s.e)
          expect(q.tip).toBeGreaterThan(q.sole)
          up = Math.max(up, q.sole)
        }
      })
      expect(Math.hypot(out![0] - s.marks[0]![0], out![1] - s.marks[0]![1])).toBeLessThan(0.5)
      expect(up).toBeGreaterThan(0.5)
      expect(s.hits).toHaveLength(away ? 0 : 1)
      const a = s.e.mo.boss!
      expect([a.flip, a.roll, a.sink]).toEqual([0, 0, 0])
      expect(Math.abs(ends(s.e).sole)).toBeLessThan(0.01)
    }
  })

  it('leaves one hole where he went in and one where he came out; each lies there four seconds, then fades and is gone', () => {
    const s = setup(9)
    startBossAttack(s.w, s.e, 'burrow')
    const seen: number[] = []
    run(s, 3.4, () => seen.push(s.drill.holed))
    expect(Math.max(...seen)).toBe(2)
    expect(s.drill.holed).toBe(2)
    run(s, 0.5 + HOLE_S + HOLE_FADE)
    expect(s.drill.holed).toBe(0)
    const d = new DrillWave()
    d.hole(1, 2)
    for (let i = 0; i < (HOLE_S - 0.1) / DT; i++) d.update(DT, { emit: noop })
    const gone = (): number => (d as unknown as { holes: Array<{ gone: { value: number } }> }).holes[0]!.gone.value
    expect(gone()).toBe(0)
    for (let i = 0; i < (HOLE_FADE / 2 + 0.1) / DT; i++) d.update(DT, { emit: noop })
    expect(gone()).toBeGreaterThan(0.4)
    expect(d.holed).toBe(1)
  })

  it('a mound of earth runs over him, and two more over his decoys: nothing tells them apart', () => {
    for (const [attack, n] of [['burrow', 1], ['decoyBurrow', 3]] as const) {
      const s = setup(8)
      startBossAttack(s.w, s.e, attack)
      let most = 0
      run(s, 4, () => { most = Math.max(most, s.drill.digging) })
      expect(most, attack).toBe(n)
      expect(s.drill.digging, attack).toBe(0)
    }
  })

  it('stopped in the middle of the dive, he comes back onto his feet', () => {
    const s = setup(6)
    startBossAttack(s.w, s.e, 'burrow')
    run(s, s.e.teleDur * 0.75)
    expect(s.e.mo.boss!.flip).toBeGreaterThan(3)
    s.e.state = 'stun'
    s.e.stunT = 1
    run(s, 0.8)
    expect([s.e.mo.boss!.flip, s.e.mo.boss!.roll, s.e.mo.boss!.sink]).toEqual([0, 0, 0])
  })
})

describe('the flight, drill first', () => {
  it('comes for the charge and for the charged blast, and he has neither any more', () => {
    const def = BOSSES.drillMaster
    expect(def.patterns).toContain('boreFlight')
    expect([...def.patterns, ...def.patterns2, def.stage2]).not.toContain('charge')
    const seen = Array.from({ length: 60 }, (_, n) => bossSpecial(def, n + 1, true, false))
    expect(new Set(seen)).toEqual(new Set([null, 'boreFlight', 'homingSalvo']))
  })

  it('he lies along his way and turns about his own length; his weak spot goes ahead with his head', () => {
    const s = setup(12, 'miss')
    startBossAttack(s.w, s.e, 'boreFlight')
    let n = 0
    let was = 0
    const spot = { x: 0, y: 0, z: 0, r: 0 }
    run(s, 1.3, () => {
      if (s.e.state !== 'act' || s.e.step !== 1 || s.e.st < 0.1) { was = s.e.mo.boss!.roll; return }
      const q = ends(s.e)
      n++
      expect(q.ahead).toBeGreaterThan(1)
      expect(Math.abs(q.tip - q.sole)).toBeLessThan(0.7)
      expect(Math.min(q.tip, q.sole)).toBeGreaterThan(0.7)
      expect(s.e.mo.boss!.roll - was).toBeCloseTo(BORE_SPIN * DT, 3)
      was = s.e.mo.boss!.roll
      weakSpotAt(s.e, spot)
      expect(Math.hypot(spot.x - s.e.x, spot.z - s.e.z)).toBeGreaterThan(0.25)
      expect(spot.y).toBeLessThan(1.8)
      expect(s.drill.boring).toBe(true)
    })
    expect(n).toBeGreaterThan(20)
    run(s, 1.2)
    expect(s.drill.boring).toBe(false)
    expect([s.e.mo.boss!.flip, s.e.mo.boss!.roll]).toEqual([0, 0])
    expect(weakSpotAt(s.e, spot).y).toBeCloseTo(1.75, 5)
  })

  it('hits a Flux who stands, once, unblockable but for a perfect block, and drops off in front of him', () => {
    for (const dist of [4, 8, 12]) {
      const s = setup(dist)
      startBossAttack(s.w, s.e, 'boreFlight')
      run(s, 2.6)
      expect(s.hits, `${dist} m`).toEqual([{ attack: 'boreFlight', blockable: false, parryable: true }])
      expect(s.e.z, `${dist} m`).toBeLessThan(30 + dist)
    }
  })

  it('a step out of the line once he is off is enough; a slide lets him pass over', () => {
    const s = setup(9)
    startBossAttack(s.w, s.e, 'boreFlight')
    run(s, 2.6, () => { if (s.e.state === 'act') s.w.player.x = 60 + 0.6 + PLAYER_R + 0.1 })
    expect(s.hits).toHaveLength(0)
    const t = setup(6, 'miss')
    startBossAttack(t.w, t.e, 'boreFlight')
    run(t, 2.6)
    expect(t.e.z).toBeGreaterThan(36 + 1)
  })

  it('into a wall he is dizzy, his drill not through it', () => {
    const s = setup(7.5, 'miss', true)
    startBossAttack(s.w, s.e, 'boreFlight')
    let stunned = false
    let far = 0
    run(s, 2, () => { stunned ||= s.e.state === 'stun'; far = Math.max(far, s.e.z) })
    expect(stunned).toBe(true)
    expect(far + BORE_TIP).toBeLessThan(39.6)
  })
})

describe('his ground', () => {
  it('breaks open as far as every ring he throws, slabs all over the floor it crosses', () => {
    expect(DRILL_REACH).toBeGreaterThan(12)
    const s = drillFeet(0.5)
    for (let r = 2; r < DRILL_REACH - 1; r++) {
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2
        expect(Math.min(...s.map(q => Math.hypot(q.x - Math.sin(a) * r, q.z - Math.cos(a) * r))), `${r} m, ${k}`).toBeLessThan(1.8)
      }
    }
  })
})
