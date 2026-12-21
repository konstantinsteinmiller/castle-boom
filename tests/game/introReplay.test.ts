// A replay of the intro from Options plays the whole film, even in the
// shortened build (owner, 2026-12-21).
import { describe, expect, it } from 'vitest'
import { shortCutDue, LAB_FROM, INTRO_END } from '@/game/story/introScript'

describe('the shortened intro', () => {
  it('a first run in the shortened build ends at the lab', () => {
    expect(shortCutDue(true, false, LAB_FROM - 0.1)).toBe(false)
    expect(shortCutDue(true, false, LAB_FROM)).toBe(true)
  })

  it('a replay from Options never cuts, to the film\'s end', () => {
    for (let t = 0; t <= INTRO_END; t += 0.5) expect(shortCutDue(true, true, t)).toBe(false)
  })

  it('the full build never cuts', () => {
    expect(shortCutDue(false, false, INTRO_END)).toBe(false)
  })
})
