// @vitest-environment jsdom
// Nobody sits a mini-boss out behind a wall or a pillar (#256): out of its sight
// for a while he is shelled, three at a time, every shell marked on the floor
// for as long as it flies; back in its sight it stops.
import { describe, expect, it } from 'vitest'
import { HIDE_AFTER, SHELL_FLIGHT, SHELL_REST, SHELLS, flushOut } from '@/game/sim/flushOut'
import { createNav } from '@/game/world/nav'
import { CELL, type MapData } from '@/game/world/levelGen'
import type { Enemy, World } from '@/game/sim/world'

const N = 20
const DT = 1 / 60
const world = () => {
  const cell = new Uint8Array(N * N).fill(1)
  // A wall across the middle, open at its ends
  for (let i = 6; i < 14; i++) cell[10 * N + i] = 0
  const map = { w: N, h: N, cell, pillars: [], room: new Int16Array(N * N), navBlock: new Uint8Array(N * N), rooms: [] } as unknown as MapData
  const marks: Array<{ x: number; z: number; t: number; dur: number }> = []
  const shells: Array<{ x: number; z: number; t: number; dur: number }> = []
  const w = {
    map, nav: createNav(map), time: 0, player: { x: 10 * CELL, z: 12 * CELL, y: 0 }, sfx: () => {},
    markers: { spawn: (x: number, z: number, _r: number, dur: number) => { marks.push({ x, z, t: w.time, dur }) } },
    lobShell: (_e: Enemy, x: number, z: number, dur: number) => { shells.push({ x, z, t: w.time, dur }) }
  } as unknown as World
  const e = { x: 10 * CELL, z: 6 * CELL, y: 0, state: 'engage', dmg: 20, floor: 0 } as unknown as Enemy
  const run = (s: number): void => { for (let t = 0; t < s; t += DT) { (w as { time: number }).time += DT; flushOut(w, e, DT) } }
  return { w, e, marks, shells, run }
}

describe('a hiding player', () => {
  it('is shelled after a while, three to a volley, each one marked where and as long as it flies', () => {
    const { marks, shells, run, w } = world()
    run(HIDE_AFTER - 0.1)
    expect(shells).toHaveLength(0)
    run(1.2)
    expect(shells).toHaveLength(SHELLS)
    expect(marks).toEqual(shells)
    for (const s of shells) expect(s.dur).toBe(SHELL_FLIGHT)
    // The first on him, the others to his sides: a step alone does not do
    expect(Math.hypot(shells[0]!.x - w.player.x, shells[0]!.z - w.player.z)).toBeLessThan(0.1)
    expect(new Set(shells.map(s => s.x.toFixed(1))).size).toBe(SHELLS)
    // A pause, then the next volley
    run(SHELL_REST * 0.7)
    expect(shells).toHaveLength(SHELLS)
    run(SHELL_REST)
    expect(shells.length).toBeGreaterThan(SHELLS)
  })

  it('is left alone in its sight, and as soon as he comes out', () => {
    const { shells, run, w } = world()
    w.player.z = 8 * CELL
    run(12)
    expect(shells).toHaveLength(0)
    w.player.z = 12 * CELL
    run(HIDE_AFTER + 0.2)
    const n = shells.length
    expect(n).toBeGreaterThan(0)
    w.player.z = 8 * CELL
    run(8)
    expect(shells).toHaveLength(n)
  })

  it('no shell from one that is stunned, down, offstage or up in a leap', () => {
    for (const how of [{ state: 'stun' }, { state: 'dead' }, { state: 'alert' }, { offstage: true }, { leap: {} }, { buried: true }]) {
      const { shells, run, e } = world()
      Object.assign(e, how)
      run(10)
      expect(shells, JSON.stringify(how)).toHaveLength(0)
    }
  })
})
