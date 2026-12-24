// @vitest-environment jsdom
/**
 * Owner, 2026-12-21: the cameo characters walk on their legs (no gliding),
 * the Masters' head scratch keeps the hand off the face, and a Shade runs
 * through the tutorial's start pad (and waits in the hidden way's den).
 */
import { describe, expect, it, vi } from 'vitest'
import { Scene, Vector3 } from 'three'
import { CameoGait, walkEase } from '@/game/sim/cameoGait'
import { BOSS_GAIT } from '@/game/models/motion'
import { buildBossRig, poseBoss } from '@/game/models/bosses'
import { poseMasterScratch } from '@/game/models/cameoPoses'
import { ShadeCameo, seesOpen, shadeDue, shadeFrom, shadeGate, SHADE_IN, SHADE_STAND, SHADE_CROUCH, SHADE_OUT } from '@/game/sim/shadeCameo'
import { generateWakeUpCall } from '@/game/world/stages/tutorial'
import { createNav } from '@/game/world/nav'
import { CELL, WALL_H } from '@/game/world/levelGen'
import { roomAt } from '@/game/sim/lessons'
import type { Particles } from '@/game/fx/particles'

vi.mock('@/game/fx/markers', async () => {
  const { Mesh } = await import('three')
  return { makeBlobShadow: () => new Mesh(), makeTeleRing: () => new Mesh(), setTeleRing: () => {}, ShockRings: class {}, TargetArrow: class {} }
})

const DT = 1 / 60
const stubs = (): unknown => new Proxy({}, { get: () => () => {} })

describe('a cameo\'s legs (CameoGait)', () => {
  const g = BOSS_GAIT.blazeMaster!
  const walk = (dist: number, secs: number, back = false) => {
    const c = new CameoGait(g, 2.4, 1.35)
    c.place(0, 0, 0)
    const s0 = c.m.stride
    for (let t = 0; t < secs; t += DT) {
      const u = Math.min(1, (t + DT) / secs)
      c.step(0, (back ? -1 : 1) * dist * walkEase(u), 0, DT)
    }
    return { c, strode: c.m.stride - s0 }
  }

  it('steps by the distance covered, not the clock', () => {
    const one = walk(1.2, 2).strode
    // Farther in the same time: more steps (longer ones too, as it hurries).
    expect(walk(2.4, 2).strode / one).toBeGreaterThan(1.3)
    // At one pace, twice the way is twice the steps (slower, it takes shorter ones).
    expect(walk(2.4, 4).strode / one).toBeCloseTo(2, 1)
    expect(one).toBeGreaterThan(0.5)
  })

  it('stands still with its feet still; backing off walks backward', () => {
    const c = new CameoGait(g, 2.4, 1.35)
    c.place(3, 4, 1)
    const s0 = c.m.stride
    for (let k = 0; k < 120; k++) c.step(3, 4, 1, DT)
    expect(c.m.stride).toBe(s0)
    expect(c.m.walk).toBe(0)
    expect(walk(2.4, 2, true).c.m.fwd).toBeLessThan(-0.5)
  })

  it('shuffles its feet turning on the spot', () => {
    const c = new CameoGait(g, 2.4, 1.35)
    c.place(0, 0, 0)
    const s0 = c.m.stride
    for (let k = 0; k < 60; k++) c.step(0, 0, (k + 1) / 60 * Math.PI, DT)
    expect(c.m.stride).toBeGreaterThan(s0)
  })

  it('a walk\'s ease starts and ends at rest and keeps a pace between', () => {
    expect(walkEase(0)).toBe(0)
    expect(walkEase(1)).toBeCloseTo(1, 9)
    const v = (u: number) => (walkEase(u + 1e-4) - walkEase(u)) / 1e-4
    expect(v(0.001)).toBeLessThan(0.05)
    expect(v(0.999)).toBeLessThan(0.05)
    expect(v(0.4)).toBeCloseTo(v(0.6), 5)
    for (let u = 0; u < 1; u += 0.01) expect(walkEase(u + 0.01)).toBeGreaterThanOrEqual(walkEase(u))
  })
})

describe('a Master\'s head scratch', () => {
  for (const id of ['blazeMaster', 'frostMaster'] as const) {
    it(`${id}: the hand at the side of the head, never in front of its face`, () => {
      const rig = buildBossRig(id)
      poseBoss(rig, id, 0, 'idle', 0, new CameoGait(BOSS_GAIT[id]!, 2.4, 1.35).m)
      poseMasterScratch(rig, id, 0.3)
      rig.root.updateMatrixWorld(true)
      const head = rig.bones.head!.getWorldPosition(new Vector3())
      const hand = new Vector3(0, -0.35, 0).applyMatrix4(rig.bones.elbowL!.matrixWorld)
      // Up by the head, not down at the chest…
      expect(hand.y).toBeGreaterThan(head.y - 0.05)
      // …beside it, not in front of the face (+z is the way it faces).
      expect(hand.z).toBeLessThan(head.z + 0.05)
      expect(Math.abs(hand.x - head.x)).toBeGreaterThan(0.1)
    })
  }
})

describe('the Shade through the start pad', () => {
  const map = generateWakeUpCall(1)
  const nav = createNav(map)
  const path = [0, 1]
  const plan = shadeGate(map, nav, path)!

  it('lands in the corridor before the pad\'s door and comes down past it out of sight', () => {
    expect(plan).not.toBeNull()
    const door = map.doors.find(d => d.from === 0 && d.to === 1)!
    // The corridor cell on the pad's side of the door.
    expect(Math.floor(plan.gate[0] / CELL)).toBe(door.i - 1)
    expect(Math.floor(plan.gate[1] / CELL)).toBe(door.j)
    expect(roomAt(map, plan.land[0], plan.land[1])).toBe(1)
    // Left of the doorway as Flux looks through it (east: left is −z)…
    expect(plan.land[1]).toBeLessThan(plan.gate[1] - CELL)
    // …and unseen from anywhere in the pad with its door OPEN (it opens on the first kill).
    const pad = map.rooms[0]!
    for (let j = pad.z0; j < pad.z0 + pad.h; j++) {
      for (let i = pad.x0; i < pad.x0 + pad.w; i++) {
        for (const [u, v] of [[0.5, 0.5], [0.05, 0.05], [0.95, 0.95], [0.05, 0.95], [0.95, 0.05]]) {
          expect(seesOpen(map, (i + u!) * CELL, (j + v!) * CELL, plan.land[0], plan.land[1])).toBe(false)
        }
      }
    }
    // (The check sees through the open doorway: straight down the corridor it sees.)
    expect(seesOpen(map, plan.gate[0] - CELL * 2, plan.gate[1], plan.gate[0] + CELL * 3, plan.gate[1])).toBe(true)
    expect(plan.top).toBeGreaterThan(WALL_H)
  })

  it('comes on the first pad kill or the ship flying off, whichever is first', () => {
    expect(shadeDue(0, false)).toBe(false)
    expect(shadeDue(1, false)).toBe(true)
    expect(shadeDue(0, true)).toBe(true)
  })

  it('leaps in from behind Flux, past the pad\'s wall', () => {
    const px = 2.5 * CELL
    const pz = 4.5 * CELL
    const [fx, fz] = shadeFrom(map, nav, 0, px, pz, plan.gate)
    // Behind him as he faces the door: west, outside the room.
    expect(fx).toBeLessThan(px - 2)
    expect(Math.abs(fz - pz)).toBeLessThan(1)
    expect(roomAt(map, fx, fz)).not.toBe(0)
  })

  it('comes in, stands a second at the door, leaps over it and is gone', () => {
    const s = new ShadeCameo({ scene: new Scene(), fx: stubs() as Particles, sfx: () => {}, shake: () => {} }, plan, 0)
    const px = 2.5 * CELL
    const pz = 4.5 * CELL
    expect(s.canStart(map, px, pz)).toBe(true)
    // Never with Flux at the door.
    expect(s.canStart(map, plan.gate[0] - 1, plan.gate[1])).toBe(false)
    s.start(map, nav, px, pz)
    const r = (s as unknown as { root: { position: Vector3 } }).root.position
    let t = 0
    const at = (u: number) => { while (t < u) { s.update(DT, px, pz); t += DT } }
    at(0.05)
    expect(r.y).toBeGreaterThan(WALL_H * 0.8)
    at(SHADE_IN + 0.1)
    expect([r.x, r.y, r.z]).toEqual([plan.gate[0], 0, plan.gate[1]])
    at(SHADE_IN + SHADE_STAND - 0.05)
    expect([r.x, r.z]).toEqual([plan.gate[0], plan.gate[1]])
    expect(s.done).toBe(false)
    at(SHADE_IN + SHADE_STAND + SHADE_CROUCH + SHADE_OUT / 2)
    expect(r.y).toBeGreaterThan(WALL_H)
    at(SHADE_IN + SHADE_STAND + SHADE_CROUCH + SHADE_OUT + 0.1)
    expect(s.done).toBe(true)
    s.dispose()
  })
})

describe('the hidden way\'s den', () => {
  it('a Shade in one Rotor Drone\'s place', () => {
    const map = generateWakeUpCall(1)
    const den = Object.values(map.sideCast ?? {}).find(c => c.some(o => o.kind === 'golem'))!
    expect(den.filter(o => o.kind === 'shade').length).toBe(1)
    expect(den.filter(o => o.kind === 'heli').length).toBe(1)
  })
})
