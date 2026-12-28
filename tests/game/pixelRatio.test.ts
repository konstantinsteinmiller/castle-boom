// The canvas's pixel ratio: the display's own, on every device and at every
// frame rate. (A slow phone's picture gets smaller, not softer: `paceWatch`.)

import { describe, expect, it } from 'vitest'
import { pixelRatioFor } from '@/game/engine/renderer'

describe('the pixel ratio', () => {
  it('is the display\'s own', () => {
    for (const d of [1, 1.25, 1.5, 1.6, 1.75, 2, 2.625, 3, 3.5, 4]) expect(pixelRatioFor(d)).toBe(d)
  })
  it('never below 1', () => {
    expect(pixelRatioFor(0.5)).toBe(1)
    expect(pixelRatioFor(0)).toBe(1)
  })
})
