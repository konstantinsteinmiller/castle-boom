// @vitest-environment jsdom
// #223 (owner, 2026-12-16): Vex's ship drops the pad's ambush instead of the
// drones beaming in from nowhere. (Owner, 2026-12-20: parked over the Charge
// room's way out, players chased it and missed the drones.) Two drones now;
// DROP_HOLD after they land it swings to his right, over the Charge room, and
// is gone. The real mission, headless (padTrail.test.ts's harness).
import { describe, expect, it, vi } from 'vitest'
vi.mock('@/game/audio/sfx', () => ({ sfx: () => {} }))
vi.mock('@/use/useAds', () => ({ showMidgameAd: async () => {} }))
vi.mock('@/use/useAdGate', () => ({ canShowInterstitial: () => false, markInterstitialShown: () => {} }))
vi.mock('@/use/useCrazyGames', () => ({ triggerHappytime: () => {} }))
vi.mock('@/game/engine/app', () => ({ app: { setMode: () => {}, setWanted: () => {} } }))
vi.mock('@/game/engine/renderer', async (orig) => {
  const f: unknown = new Proxy(function () {}, {
    get: (_t, k) => (k === Symbol.toPrimitive ? () => 1 : k === 'then' ? undefined : f), apply: () => f, set: () => true
  })
  return { ...(await orig<object>()), getRenderer: () => f, hasRenderer: () => false }
})
const done = vi.hoisted(() => ({ finishes: [] as boolean[] }))
vi.mock('@/game/flow', async (orig) => ({
  ...(await orig<typeof import('@/game/flow')>()),
  finishMission: async (success: boolean) => { done.finishes.push(success) },
  retryFromSnapshot: async () => {}
}))
vi.mock('@/game/state/profile', async (orig) => ({
  ...(await orig<typeof import('@/game/state/profile')>()),
  writeSnapshot: () => {},
  saveProfile: () => {}
}))

import { Mission, setupFromQuest } from '@/game/sim/mission'
import { tutorialQuest } from '@/game/data/quests'
import { createInput, consumeEdges } from '@/game/engine/input'
import { hud } from '@/game/state/hud'
import { profile } from '@/game/state/profile'

// No 2D canvas in jsdom: every texture paints into a context that takes anything.
const ctx: unknown = new Proxy(function () {}, {
  get: (_t, k) => (k === 'width' || k === 'height' ? 1 : k === 'data' ? new Uint8ClampedArray(4 * 256 * 256) : k === Symbol.toPrimitive ? () => 0 : ctx),
  set: () => true,
  apply: () => ctx
})
;(globalThis as unknown as { Path2D: unknown }).Path2D = class { constructor() { return ctx as object } }
;(HTMLCanvasElement.prototype as unknown as { getContext: () => unknown }).getContext = () => ctx

const seedRandom = (seed: number): void => {
  let a = seed >>> 0
  Math.random = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}


import { Vector3 } from 'three'
import { OPENING_LEAD, AMBUSH_AT, AWAY_LEN, DROP_HOLD, OVER_H, SHIP_AT, SHIP_ARRIVE, SHIP_SCALE } from '@/game/sim/tutorialOpening'
import { BEAM_IN_LAND } from '@/game/sim/beamIn'
import { CELL } from '@/game/world/levelGen'
import { setDeviceTier } from '@/game/engine/sceneTier'

// The ship does not fly on a weak device, and a test job capped to one core reads as one
setDeviceTier('strong')

describe("Vex's ship drops the ambush, then flies off over the way on", () => {
  it('in view as it drops; the drones take over where the dropped ones land; 2 s later it swings right, over the Charge room, and is gone', async () => {
    seedRandom(11)
    profile.level = 1
    const input = createInput()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const m = (await Mission.create(setupFromQuest(tutorialQuest(), null), input)) as any
    m.enter()
    const STEP = 1 / 60
    let t = 0
    const run = (until: number, each?: () => void) => {
      for (; t < until; t += STEP) { each?.(); m.update(STEP, true); consumeEdges(input) }
    }
    // The opening's own clock starts with the beam-in (owner, 2026-12-25).
    const op = m.opening
    run(STEP)
    expect(hud.phase).toBe('beamIn')
    // 10 % smaller than the model: it filled the sky over the pad.
    expect(SHIP_SCALE).toBeCloseTo(0.9)
    expect(op.ship.scale.x).toBeCloseTo(SHIP_SCALE)
    /** Step until the opening's clock reads `at` (s). */
    const runOp = (at: number, each?: () => void) => { while (op.t < at) run(t + STEP, each) }
    expect(op.t).toBeLessThan(SHIP_AT)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ambush = m.enemies.filter((e: any) => e.ambush)
    expect(ambush).toHaveLength(2)
    // Still offstage while the dropped ones fly down…
    runOp(AMBUSH_AT - 0.1)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(ambush.every((e: any) => e.offstage)).toBe(true)
    // …then in, awake, the moment he lands, exactly where the dropped ones
    // did, and they hold still there until he has control.
    runOp(AMBUSH_AT + 0.05)
    expect(hud.phase).toBe('beamIn')
    const stand = (): void => {
      for (let n = 0; n < 2; n++) {
        const e = ambush[n]
        expect(e.offstage).toBe(false)
        expect(e.awake).toBe(true)
        expect(Math.hypot(e.x - m.ambushDrop[n][0], e.z - m.ambushDrop[n][2])).toBeLessThan(0.01)
      }
    }
    stand()
    // Hanging at its drop spot, in front of him and up over the pad's walls,
    // and the drones in view under it, the moment he has control.
    let dropSeen = false
    runOp(OPENING_LEAD + 0.2, () => {
      if (dropSeen || hud.phase !== 'play') return
      dropSeen = true
      expect(op.flight).toBe('hold')
      stand()
      m.render(1, STEP)
      const ship = op.ship.position as Vector3
      const ndc = ship.clone().project(m.camera)
      expect(Math.abs(ndc.x)).toBeLessThan(1)
      expect(ndc.y).toBeLessThan(1)
      expect(ndc.y).toBeGreaterThan(0)
      expect(ndc.z).toBeLessThan(1)
      for (const e of ambush) {
        const at = new Vector3(e.x, e.y, e.z).project(m.camera)
        expect(Math.abs(at.x)).toBeLessThan(1)
        expect(Math.abs(at.y)).toBeLessThan(1)
        expect(at.z).toBeLessThan(1)
      }
    })
    expect(dropSeen).toBe(true)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(op.drops.every((d: any) => !d.root.visible)).toBe(true)
    // Still hanging there, DROP_HOLD after they landed…
    runOp(AMBUSH_AT + DROP_HOLD - 0.1)
    expect(op.flight).toBe('hold')
    const hang = (op.ship.position as Vector3).clone()
    // …then away: first to his right (from where he looked at the drop),
    // then over the middle of the Charge room, OVER_H up.
    const r1 = m.walk.plan.gates[1].room
    const rr = m.map.rooms[r1]
    const cx = (rr.x0 + rr.w / 2) * CELL
    const cz = (rr.z0 + rr.h / 2) * CELL
    const right = { x: op.bend.x - op.dropAt.x, z: op.bend.z - op.dropAt.z }
    let rightMost = 0
    let nearest = Infinity
    let nearestY = 0
    runOp(AMBUSH_AT + DROP_HOLD + AWAY_LEN + 0.05, () => {
      if (op.flight !== 'away' && op.flight !== 'leave') return
      const p = op.ship.position as Vector3
      rightMost = Math.max(rightMost, ((p.x - hang.x) * right.x + (p.z - hang.z) * right.z) / Math.hypot(right.x, right.z))
      const d = Math.hypot(p.x - cx, p.z - cz)
      if (d < nearest) { nearest = d; nearestY = p.y }
    })
    expect(rightMost).toBeGreaterThan(3)
    expect(nearest).toBeLessThan(1)
    expect(nearestY).toBeGreaterThan(OVER_H - 1.5)
    expect(op.flight).toBe('leave')
    // It never comes back to park: gone a few seconds on, whatever the doors do.
    runOp(AMBUSH_AT + DROP_HOLD + AWAY_LEN + 5)
    expect(op.flight).toBe('gone')
    expect(op.ship.visible).toBe(false)
  }, 120_000)

  // Players ran at the shut door with nothing to shoot, and quit: a press
  // skips the beam-in but the drones' clock ran on (2.3 s more), and it only
  // ran once a frame (three times slower at 20 fps).
  it.each([['skipped', 1, true], ['at 20 fps', 3, false]] as const)('beam-in %s: the drones are there with control', async (_n, perFrame, skip) => {
    seedRandom(11)
    profile.level = 1
    const input = createInput()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const m = (await Mission.create(setupFromQuest(tutorialQuest(), null), input)) as any
    m.enter()
    const STEP = 1 / 60
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ambush = m.enemies.filter((e: any) => e.ambush)
    let landed = false
    for (let k = 0; k < 400 && hud.phase !== 'play'; k++) {
      if (skip && k * STEP * perFrame > 0.4) input.anyPressed = true
      for (let n = 0; n < perFrame && hud.phase !== 'play'; n++) {
        m.update(STEP, n === 0)
        if (hud.phase === 'beamIn' && m.phaseT > BEAM_IN_LAND + 0.06) {
          landed = true
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          expect(ambush.every((e: any) => !e.offstage)).toBe(true)
        }
      }
      consumeEdges(input)
    }
    expect(hud.phase).toBe('play')
    expect(landed).toBe(!skip)
    for (let n = 0; n < 2; n++) {
      expect(ambush[n].offstage).toBe(false)
      expect(ambush[n].awake).toBe(true)
      expect(Math.hypot(ambush[n].x - m.ambushDrop[n][0], ambush[n].z - m.ambushDrop[n][2])).toBeLessThan(0.01)
    }
    expect(m.opening.ship.visible).toBe(true)
    expect(m.opening.flight).toBe('hold')
  }, 120_000)
})
