// @vitest-environment jsdom
// #perf-Analysis round three (2026-12-20): on a weak device a machine nobody
// sees, outside Flux's room, thinks at 12 Hz on the time it saved up.
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})
import { createEnemy, slowAi, aiStep, AI_SLOW_STEP } from '@/game/sim/enemies'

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
