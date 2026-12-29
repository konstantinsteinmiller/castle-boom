// @vitest-environment jsdom
// #perf-Analysis round three (2026-12-20): on a weak device a machine nobody
// sees, outside Flux's room, thinks at 12 Hz on the time it saved up.
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})
import { createEnemy, slowAi, aiStep, AI_SLOW_STEP, NAP_STEP, napping, farSeen, farStep, farAlpha, farEnd, FAR_SEEN, mayStop, stopStep, DROWSE_AFTER } from '@/game/sim/enemies'

describe('slow thinking for machines nobody sees', () => {
  it('a weak device: a machine nobody sees, outside Flux\'s room, thinks at 12 Hz on the time it saved up', () => {
    const e = createEnemy('trooper', 1, 30, 30, 3)
    e.root.visible = false
    expect(slowAi(e, 1, 3)).toBe(true)
    // Drawn, in Flux's room, under the floor, a boss, or dying: every step.
    e.root.visible = true
    expect(slowAi(e, 1, 3)).toBe(false)
    e.root.visible = false
    expect(slowAi(e, 3, 3)).toBe(false)
    expect(slowAi(e, -1, 3)).toBe(false)
    e.buried = true
    expect(slowAi(e, 1, 3)).toBe(false)
    e.buried = false
    e.boss = true
    expect(slowAi(e, 1, 3)).toBe(false)
    e.boss = false
    // No time is lost: what the skipped steps saved up is thought in one.
    e.aiAcc = 0
    let thought = 0
    let steps = 0
    for (let i = 0; i < 60; i++) {
      const d = aiStep(e, 1 / 60, true)
      if (d > 0) { thought += d; steps++ }
    }
    expect(steps).toBeGreaterThanOrEqual(11)
    expect(steps).toBeLessThanOrEqual(13)
    expect(thought + (e.aiAcc ?? 0)).toBeCloseTo(1, 6)
    expect(e.aiAcc!).toBeLessThan(AI_SLOW_STEP)
    // Seen again: back on every step, the remainder thought at once.
    const left = e.aiAcc!
    expect(aiStep(e, 1 / 60, false)).toBeCloseTo(1 / 60 + left, 9)
    expect(aiStep(e, 1 / 60, false)).toBe(1 / 60)
  })
})

describe('the weak tier: asleep far off at 3 Hz, seen from afar at 10 Hz', () => {
  it('naps only asleep, and farther off than it could notice Flux before its next thought', () => {
    const e = createEnemy('trooper', 1, 30, 30, 3)
    e.root.visible = false
    expect(napping(e, 60)).toBe(true)
    expect(napping(e, e.def.aggro + 2)).toBe(false)
    e.awake = true
    expect(napping(e, 60)).toBe(false)
    e.awake = false
    e.burnT = 1
    expect(napping(e, 60)).toBe(false)
    e.burnT = 0
    e.aiAcc = 0
    let steps = 0
    for (let i = 0; i < 60; i++) if (aiStep(e, 1 / 60, true, NAP_STEP) > 0) steps++
    expect(steps).toBeGreaterThanOrEqual(2)
    expect(steps).toBeLessThanOrEqual(3)
  })

  it('a fight, a hit, the lock or a near machine is never slowed', () => {
    const e = createEnemy('trooper', 1, 30, 30, 3)
    e.root.visible = true
    e.awake = true
    e.state = 'engage'
    expect(farSeen(e, 20, false)).toBe(true)
    expect(farSeen(e, FAR_SEEN - 1, false)).toBe(false)
    expect(farSeen(e, 20, true)).toBe(false)
    for (const s of ['alert', 'tele', 'act', 'recover', 'stun', 'dead'] as const) {
      e.state = s
      expect(farSeen(e, 20, false), s).toBe(false)
    }
    e.state = 'engage'
    e.flash = 0.5
    expect(farSeen(e, 20, false)).toBe(false)
    e.flash = 0
    e.boss = true
    expect(farSeen(e, 20, false)).toBe(false)
  })

  it.each([[60], [30]])('at %i steps a second its picture walks on evenly, and never jumps when it is back on every step', (hz) => {
    const dt = 1 / hz
    const speed = 3
    const e = createEnemy('trooper', 1, 30, 30, 3)
    e.floor = 0
    const think = (d: number): void => {
      e.px = e.x; e.py = e.y; e.pz = e.z; e.mo.pyaw = e.yaw
      e.anim += d
      e.x += speed * d
      e.yaw += d
      e.floor! += d
    }
    const shown = (alpha: number): [number, number, number] => {
      const a = farAlpha(e, alpha, dt)
      return [e.px + (e.x - e.px) * a, e.mo.pyaw + (e.yaw - e.mo.pyaw) * a, e.paceT ? e.anim - e.paceT * (1 - a) : e.anim]
    }
    think(dt)
    let was = shown(1)
    const x0 = e.x
    let thoughts = 0
    const far = Math.round(2.05 * hz)
    for (let i = 0; i < far + 20; i++) {
      if (i < far) {
        const d = farStep(e, dt)
        if (d > 0) { think(d); thoughts++ }
      } else {
        if (e.paceT) farEnd(e, dt)
        think(dt)
      }
      for (const alpha of [0, 0.5, 1]) {
        const now = shown(alpha)
        // Half a step's way at most between two pictures, never back.
        expect(now[0] - was[0], `x, step ${i}`).toBeGreaterThanOrEqual(-1e-6)
        expect(now[0] - was[0], `x, step ${i}`).toBeLessThanOrEqual(speed * dt * 0.5 + 1e-6)
        expect(now[1] - was[1], `yaw, step ${i}`).toBeLessThanOrEqual(dt * 0.5 + 1e-6)
        expect(Math.abs(now[2] - was[2]), `clock, step ${i}`).toBeLessThanOrEqual(dt + 1e-6)
        was = now
      }
    }
    expect(thoughts).toBeLessThanOrEqual(21)
    // As far as at every step, but for the tenth of a second it is behind.
    expect(e.x - x0).toBeGreaterThan(speed * ((far + 20) * dt - 0.12))
  })
})

describe('more than a room away: stopped', () => {
  const chaser = () => {
    const e = createEnemy('trooper', 1, 30, 30, 3)
    e.awake = true
    e.state = 'engage'
    e.root.visible = true
    return e
  }
  it('stops who waits or chases; never a fight, a boss, the locked one, or one just hit', () => {
    const e = chaser()
    expect(mayStop(e, 40, false)).toBe(true)
    expect(mayStop(e, 40, true)).toBe(false)
    // In view and close (a way without a door): it still sees him.
    expect(mayStop(e, FAR_SEEN - 1, false)).toBe(false)
    e.root.visible = false
    expect(mayStop(e, FAR_SEEN - 1, false)).toBe(true)
    for (const s of ['alert', 'tele', 'act', 'recover', 'stun', 'dead'] as const) {
      e.state = s
      expect(mayStop(e, 40, false), s).toBe(false)
    }
    e.state = 'engage'
    for (const k of ['boss', 'offstage', 'sky', 'buried', 'pounce'] as const) {
      e[k] = true
      expect(mayStop(e, 40, false), k).toBe(false)
      e[k] = false
    }
    e.hotT = 2
    expect(mayStop(e, 40, false)).toBe(false)
  })

  it('stands on its spot, breathes in view, and gives up the chase', () => {
    const e = chaser()
    e.px = 29.8
    e.mo.walk = 1
    e.mo.speed = 2
    const { x, z, anim } = e
    for (let t = 0; t < DROWSE_AFTER + 0.2; t += 1 / 30) stopStep(e, 1 / 30)
    expect([e.x, e.z, e.px, e.pz]).toEqual([x, z, x, z])
    expect(e.anim).toBeGreaterThan(anim + DROWSE_AFTER)
    expect(e.mo.walk).toBe(0)
    expect(e.awake).toBe(false)
    expect(e.state).toBe('idle')
  })
})
