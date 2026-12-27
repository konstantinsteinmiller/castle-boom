// @vitest-environment jsdom
// The ten challenge mini-bosses against an expert (skill 95): shorter warnings,
// a shorter distance, aimed at where he is going, and every sign still true.
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})
import { generateMap, cellCenter, CELL } from '@/game/world/levelGen'
import { createNav } from '@/game/world/nav'
import { createMiniBoss, startMiniBoss, updateMiniBoss } from '@/game/sim/miniBosses'
import { MINI_BOSSES } from '@/game/sim/miniBoss/registry'
import type { MiniBossSpec } from '@/game/sim/miniBoss/types'
import { Foresight } from '@/game/sim/foresight'
import { WARN_LEAST } from '@/game/sim/skill'
import type { Enemy, World } from '@/game/sim/world'

const DT = 1 / 60
const SPECS = Object.values(MINI_BOSSES) as MiniBossSpec[]

const fight = (spec: MiniBossSpec, score: number, secs = 45, walk = false) => {
  const map = generateMap({ seed: 4242, rooms: 9, boss: false, challenge: true })
  const ch = map.challenge!
  const room = map.rooms[ch.room]!
  const e = createMiniBoss(spec, 8, cellCenter(ch.at[0]), cellCenter(ch.at[1]), room)
  const cx = (room.x0 + room.w / 2) * CELL
  const cz = (room.z0 + room.h / 2) * CELL
  const stub = (): void => {}
  let t = 0
  const marks: Array<{ x: number; z: number; end: number }> = []
  const shells: Array<{ x: number; z: number; end: number }> = []
  const teles: Array<{ attack: string; dur: number }> = []
  const w = {
    map, nav: createNav(map), time: 0, player: { x: cx + 4, z: cz, y: 0, yaw: 0, pitch: 0 },
    combat: { hp: 100, maxHp: 100, dead: false, slideT: 0, iframes: 0 }, enemies: [e],
    fx: { emit: stub, sparks: stub, orbBurst: stub, flash: stub, riseRing: stub },
    markers: { spawn: (x: number, z: number, _r: number, dur: number) => { marks.push({ x, z, end: t + dur }) }, aim: stub, keep: stub, lane: stub, hold: stub, cancel: stub, release: stub },
    shocks: { spawn: stub, spawnLinear: stub },
    hitPlayer: () => 'hit', fireEnemyShot: stub, spawnWave: stub, spawnRing: stub, fireOrb: stub, shake: stub, sfx: stub, pull: stub, slowPlayer: stub, spawnEnemy: stub,
    lobShell: (_e: Enemy, x: number, z: number, dur: number) => { shells.push({ x, z, end: t + dur }) },
    foresight: new Foresight([score, score, score, score])
  } as unknown as World & { foresight: Foresight }
  startMiniBoss(e)
  let dist = 0
  let n = 0
  let teleFor = 0
  for (let k = 0; k < secs / DT; k++) {
    t = w.time = k * DT
    w.player.x = cx + Math.cos(t * 0.6) * 4
    w.player.z = cz + Math.sin(t * 0.6) * 4
    w.foresight.step(w as never, DT, true)
    // (His answers would move the score)
    w.foresight.meter.parts.defence = score / 100
    w.foresight.meter.parts.health = score / 100
    // Only its walk: no attack ever comes due
    if (walk && e.state === 'engage') e.cd = 9
    const was = e.state
    updateMiniBoss(w, e, DT)
    if (was === 'tele') teleFor += DT
    if (was === 'tele' && e.state === 'act') teles.push({ attack: e.attack, dur: teleFor })
    if (e.state !== 'tele') teleFor = 0
    if (e.state === 'engage') { dist += Math.hypot(e.x - w.player.x, e.z - w.player.z); n++ }
  }
  return { marks, shells, teles, dist: dist / Math.max(1, n) }
}

describe.each(SPECS.map(s => [s.id, s] as const))('%s against an expert', (_id, spec) => {
  it('warns for less time, never too little, and marks where and when its shells land', () => {
    const hard = fight(spec, 95)
    const built = fight(spec, 5)
    expect(hard.teles.length).toBeGreaterThan(4)
    for (const x of hard.teles) expect(x.dur).toBeGreaterThan(WARN_LEAST - 0.04)
    const mean = (r: typeof hard, a: string): number => { const l = r.teles.filter(x => x.attack === a); return l.reduce((s, x) => s + x.dur, 0) / l.length }
    const both = [...new Set(hard.teles.map(x => x.attack))].filter(a => built.teles.some(x => x.attack === a) && a !== 'circle')
    expect(both.length).toBeGreaterThan(0)
    for (const a of both) {
      expect(mean(hard, a) / mean(built, a), a).toBeLessThan(0.85)
      expect(mean(hard, a) / mean(built, a), a).toBeGreaterThan(0.5)
    }
    for (const s of hard.shells) {
      const m = hard.marks.find(q => Math.hypot(q.x - s.x, q.z - s.z) < 0.05 && Math.abs(q.end - s.end) < 0.2)
      expect(m, `a shell at ${s.x.toFixed(1)}, ${s.z.toFixed(1)}`).toBeTruthy()
    }
  })
})

it('the distance they keep as they walk is shorter', () => {
  // (The spider keeps to the walls, the brute already stands at arm's length)
  const moved = SPECS.filter(s => !/spider|brute/i.test(s.id)).map(s => fight(s, 95, 30, true).dist / fight(s, 80, 30, true).dist)
  expect(moved.reduce((a, b) => a + b) / moved.length).toBeLessThan(0.85)
})
