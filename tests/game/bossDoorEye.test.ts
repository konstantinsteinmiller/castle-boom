// The boss door's red eye: a small blink while the Master waits, still and dim
// once he has fallen (owner, 2026-12-25).
import { describe, expect, it } from 'vitest'
import { eyeBlink } from '@/game/models/props'

describe('the boss door\'s eye', () => {
  it('blinks softly, under once a second, and is still when the warning is off', () => {
    const at = Array.from({ length: 480 }, (_, k) => eyeBlink(k / 60, 1))
    expect(Math.max(...at)).toBeGreaterThan(Math.min(...at) * 1.6)
    let ups = 0
    for (let k = 1; k < at.length; k++) {
      if (at[k]! > 0.8 && at[k - 1]! <= 0.8) ups++
      // (No hard flash: never a big step within a frame)
      expect(Math.abs(at[k]! - at[k - 1]!)).toBeLessThan(0.1)
    }
    expect(ups).toBe(5)
    expect(new Set(Array.from({ length: 60 }, (_, k) => eyeBlink(k / 20, 0))).size).toBe(1)
  })
})
