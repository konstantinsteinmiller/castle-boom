// The live skill score and what it does to every machine (owner, 2026-12-27):
// pause between attacks +20 % … -20 %, walking speed -10 % … +20 %, a
// mini-boss's warning down to -40 %.
import { describe, expect, it } from 'vitest'
import { SkillMeter, bandMul, bossWarnMul, leadShare, learns, mobPauseMul, pauseMul, speedMul, warnMul, PART_POINTS, SKILL_START } from '@/game/sim/skill'

const play = (m: SkillMeter, rounds: number, o: { dodge: number; hit: number; aim: number; perfect: number; lost: number }): number => {
  // Spread evenly, so the result does not hang on luck
  const due = (k: number, share: number): boolean => Math.floor((k + 1) * share) > Math.floor(k * share)
  for (let k = 0; k < rounds; k++) {
    m.attack(due(k, o.dodge) ? 'dodge' : due(k, o.hit) ? 'hit' : 'block')
    for (let n = 0; n < 2; n++) m.shot(true, due(k * 2 + n, o.aim))
    m.release(due(k, o.perfect))
    m.fought(5, o.lost)
  }
  return m.score
}

describe('the live skill score', () => {
  it('starts in the middle, where nothing changes', () => {
    const m = new SkillMeter()
    expect(m.score).toBe(SKILL_START)
    expect(pauseMul(m.score)).toBe(1)
    expect(speedMul(m.score)).toBe(1)
    expect(leadShare(m.score)).toBe(0)
    expect(Object.values(PART_POINTS).reduce((a, b) => a + b)).toBe(100)
  })

  it('tells a weak player from an average one and an expert within a fight', () => {
    const weak = play(new SkillMeter(), 25, { dodge: 0.1, hit: 0.8, aim: 0.4, perfect: 0.05, lost: 0.15 })
    const fair = play(new SkillMeter(), 25, { dodge: 0.45, hit: 0.3, aim: 0.7, perfect: 0.3, lost: 0.05 })
    const expert = play(new SkillMeter(), 25, { dodge: 0.9, hit: 0.03, aim: 0.95, perfect: 0.8, lost: 0.004 })
    expect(weak).toBeLessThan(25)
    expect(fair).toBeGreaterThan(40)
    expect(fair).toBeLessThan(70)
    expect(expert).toBeGreaterThan(85)
  })

  it('weighs a missed charged shot three times a missed quick one, and an assisted one half', () => {
    const lost = (charged: boolean, assisted = false): number => { const m = new SkillMeter(); m.shot(charged, false, assisted); return SKILL_START - m.score }
    expect(lost(true) / lost(false)).toBeCloseTo(3, 5)
    expect(lost(true, true) / lost(true)).toBeCloseTo(0.5, 5)
  })

  it('does not care in which order hits and misses came', () => {
    const run = (hits: number[]): number => { const m = new SkillMeter(); for (let k = 0; k < 30; k++) for (const h of hits) m.shot(false, h === 1); return m.score }
    expect(Math.abs(run([1, 1, 0, 1, 0]) - run([0, 0, 1, 1, 1]))).toBeLessThan(3)
    // Six in ten: 40 % of the marks for aim, whatever came first
    expect(Math.abs(run([1, 1, 0, 1, 0]) - (SKILL_START - PART_POINTS.aim * 0.1))).toBeLessThan(2.5)
  })

  it('stays between 0 and 100, and comes back from the save as it was', () => {
    const m = new SkillMeter()
    play(m, 400, { dodge: 1, hit: 0, aim: 1, perfect: 1, lost: 0 })
    expect(m.score).toBeLessThanOrEqual(100)
    expect(new SkillMeter(m.save()).score).toBeCloseTo(m.score, 0)
    for (const bad of [undefined, null, 'x', [1, 2], [1, 2, NaN, 4]]) expect(new SkillMeter(bad).score).toBe(SKILL_START)
    for (let k = 0; k < 50; k++) m.down()
    expect(m.score).toBeGreaterThanOrEqual(0)
  })
})

describe('what it steers', () => {
  it('pause: +20 % for the weakest, -20 % for the best, never beyond', () => {
    expect(pauseMul(0)).toBeCloseTo(1.2)
    expect(pauseMul(10)).toBeCloseTo(1.2)
    expect(pauseMul(90)).toBeCloseTo(0.8)
    expect(pauseMul(100)).toBeCloseTo(0.8)
  })

  it('an ordinary machine: up to ×2.6 for a player in trouble, the same as a boss from 50 on', () => {
    for (const s of [0, 10]) expect(mobPauseMul(s)).toBeCloseTo(2.6)
    expect(mobPauseMul(20)).toBeCloseTo(2.1)
    expect(mobPauseMul(35)).toBeCloseTo(1.4)
    for (const s of [50, 70, 90, 100]) expect(mobPauseMul(s)).toBe(pauseMul(s))
    for (let s = 1; s <= 100; s++) {
      expect(mobPauseMul(s)).toBeLessThanOrEqual(mobPauseMul(s - 1))
      expect(mobPauseMul(s)).toBeGreaterThanOrEqual(pauseMul(s))
    }
  })

  it('walking speed: -10 % for the weakest, +20 % for the best', () => {
    expect(speedMul(0)).toBeCloseTo(0.9)
    expect(speedMul(100)).toBeCloseTo(1.2)
    for (let s = 1; s <= 100; s++) {
      expect(speedMul(s)).toBeGreaterThanOrEqual(speedMul(s - 1))
      expect(pauseMul(s)).toBeLessThanOrEqual(pauseMul(s - 1))
      expect(warnMul(s)).toBeLessThanOrEqual(warnMul(s - 1))
    }
  })

  it('leads above 60, learns above 80', () => {
    expect(leadShare(60)).toBe(0)
    expect(leadShare(61)).toBeGreaterThan(0.4)
    expect(leadShare(100)).toBe(1)
    expect(learns(80)).toBe(false)
    expect(learns(81)).toBe(true)
  })

  it('the distance a boss keeps: its own up to 80, 30 % less for an expert', () => {
    for (const s of [0, 50, 80]) expect(bandMul(s)).toBe(1)
    expect(bandMul(85)).toBeCloseTo(0.85)
    for (const s of [90, 100]) expect(bandMul(s)).toBeCloseTo(0.7)
  })

  it("a mini-boss's warning: about -10 % at 20 to 40, -40 % from 80", () => {
    expect(warnMul(0)).toBe(1)
    for (const s of [20, 30, 40]) expect(warnMul(s)).toBeCloseTo(0.9)
    for (const s of [80, 90, 100]) expect(warnMul(s)).toBeCloseTo(0.6)
  })

  it("a boss's warning: -10 % at 50, -30 % at 80, -40 % from 90; as built for whoever is still learning", () => {
    for (const s of [0, 20, 45]) expect(bossWarnMul(s)).toBe(1)
    expect(bossWarnMul(50)).toBeCloseTo(0.9)
    expect(bossWarnMul(65)).toBeCloseTo(0.8)
    expect(bossWarnMul(80)).toBeCloseTo(0.7)
    for (const s of [90, 100]) expect(bossWarnMul(s)).toBeCloseTo(0.6)
    // A mini-boss's is never the longer of the two from there on
    for (let s = 50; s <= 100; s++) expect(warnMul(s)).toBeLessThanOrEqual(bossWarnMul(s) + 1e-9)
  })
})
