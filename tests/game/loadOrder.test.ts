// The machines' modules import each other in rings (the Ice Golem is the
// Icebreaker Brute's own module). Loaded with `enemies` first, as the game
// does, one more import from the wrong side leaves a constant unread and the
// game does not start (2026-12-28), while every other test passes.

import { expect, it } from 'vitest'
import { HOPPER_LEAP_R } from '@/game/sim/enemies'
import { BOSS_REACH } from '@/game/sim/attackReach'

it('loads the machines before the mini-bosses, as the game does', () => {
  expect(HOPPER_LEAP_R).toBeGreaterThan(0)
  expect(Object.keys(BOSS_REACH).length).toBeGreaterThan(5)
})
