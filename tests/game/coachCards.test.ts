// 2.6.4 playtests: two desktop players never really found the movement keys.
// One pressed Space once, which put the big keys card away for good, and left
// without walking; one drove with W alone. The keys card now goes only when
// Flux walks, comes sooner, and a strafe card (A and D lit) follows a player
// who walks or shoots for 30 s without ever strafing.
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/game/state/profile', () => ({ profile: { tips: {} as Record<string, unknown> }, saveProfile: () => {} }))
import { Coach, KEYS_ALARM_AFTER, keysAlarmOn, STRAFE_ALARM_AFTER, STRAFE_ALARM_FOR, STRAFE_ALARM_MAX, type CoachContext } from '@/game/sim/coach'
import { profile } from '@/game/state/profile'

const base = (time: number, over: Partial<CoachContext> = {}): CoachContext => ({
  time, family: 'mouse', playing: true, combat: false, aimCandidate: false,
  teleBlock: false, teleRed: false, hp01: 1, tanks: 0, hasWeapon: false, canInteract: false, ...over
})
const STEP = 1 / 15
/** Run from t0 to t1, `over` per step; returns the seconds the strafe card was up. */
const run = (c: Coach, t0: number, t1: number, over: (t: number) => Partial<CoachContext> = () => ({})): number => {
  let up = 0
  for (let t = t0; t <= t1 + 1e-9; t += STEP) {
    c.update(base(t, over(t)))
    if (c.strafeAlarm) up += STEP
  }
  return up
}

beforeEach(() => { profile.tips = {} })

describe('the keys card', () => {
  it('comes after KEYS_ALARM_AFTER s of looking without walking, whatever keys were pressed', () => {
    expect(KEYS_ALARM_AFTER).toBeLessThanOrEqual(2)
    expect(keysAlarmOn('mouse', true, false, KEYS_ALARM_AFTER)).toBe(true)
    expect(keysAlarmOn('mouse', true, true, 10)).toBe(false)
    expect(keysAlarmOn('touch', true, false, 10)).toBe(false)
    const c = new Coach()
    c.looked(1)
    run(c, 0, 3, () => ({ keyed: true }))
    expect(c.keysAlarm).toBe(true)
    c.moved(0.5)
    run(c, 3.1, 3.5)
    expect(c.keysAlarm).toBe(false)
  })
})

describe('the strafe card', () => {
  it('shows after 30 s of walking without a strafe, for 10 s, at most twice a mission', () => {
    const c = new Coach()
    c.moved(1)
    expect(run(c, 0, STRAFE_ALARM_AFTER - 1, () => ({ active: true }))).toBe(0)
    const up = run(c, STRAFE_ALARM_AFTER - 1, 200, () => ({ active: true }))
    expect(up).toBeGreaterThan(STRAFE_ALARM_FOR * STRAFE_ALARM_MAX - 0.5)
    expect(up).toBeLessThan(STRAFE_ALARM_FOR * STRAFE_ALARM_MAX + 0.5)
  })
  it('waits for the player to get going, and not in a fight', () => {
    const c = new Coach()
    expect(run(c, 0, 60)).toBe(0)
    expect(run(c, 60, 100, () => ({ active: true, combat: true }))).toBe(0)
    expect(run(c, 100, 101)).toBeGreaterThan(0)
  })
  it('goes at the first strafe and never comes back', () => {
    const c = new Coach()
    run(c, 0, STRAFE_ALARM_AFTER + 2, () => ({ active: true }))
    expect(c.strafeAlarm).toBe(true)
    run(c, STRAFE_ALARM_AFTER + 2, STRAFE_ALARM_AFTER + 3, () => ({ strafing: true }))
    expect(c.strafeAlarm).toBe(false)
    expect(run(new Coach(), 0, 200, () => ({ active: true }))).toBe(0)
  })
  it('never on touch', () => {
    expect(run(new Coach(), 0, 200, () => ({ active: true, family: 'touch' }))).toBe(0)
  })
})
