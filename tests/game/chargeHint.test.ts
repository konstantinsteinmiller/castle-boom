// @vitest-environment jsdom
// (Owner, 2026-12-28) The Charge room teaches nothing by force: its door is open.
// Who has not let a charged shot go hears how from Atlas, among the training
// drones or later in a fight, three times at most and never once he has.
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/game/audio/sfx', () => ({ sfx: () => {} }))
vi.mock('@/use/useAds', () => ({ showMidgameAd: async () => {} }))
vi.mock('@/use/useAdGate', () => ({ canShowInterstitial: () => false, markInterstitialShown: () => {} }))
vi.mock('@/use/useCrazyGames', () => ({ triggerHappytime: () => {} }))
vi.mock('@/game/engine/app', () => ({ app: { setMode: () => {}, setWanted: () => {} } }))

import { generateWakeUpCall } from '@/game/world/stages/tutorial'
import { roomCenter } from '@/game/world/levelGen'
import { Mission } from '@/game/sim/mission'
import { hud } from '@/game/state/hud'

const map = generateWakeUpCall(1)

const rig = (room: number, o: { drones?: boolean; tutorial?: boolean } = {}) => {
  const [x, z] = roomCenter(map.rooms[room]!)
  const [dx, dz] = roomCenter(map.rooms[1]!)
  const said: string[] = []
  const m = Object.create(Mission.prototype) as Record<string, unknown> & { stepChargeHint(playing: boolean, dt: number): void }
  Object.defineProperty(m, 'map', { value: map })
  Object.assign(m, {
    setup: { tutorial: o.tutorial ?? true }, player: { x, z }, charged: false, chargeHintT: 0, chargeHints: 0,
    training: { done: new Set<string>() }, lessons: { droneAt: o.drones === false ? null : { x: dx, z: dz } },
    duelOn: () => false, bossStarted: false, say: (k: string) => { said.push(k) }
  })
  const run = (secs: number, playing = true) => { for (let t = 0; t < secs; t += 0.1) m.stepChargeHint(playing, 0.1) }
  return { m, said, run }
}

afterEach(() => { hud.combat = false })

describe('Atlas on the charged shot', () => {
  it('after five seconds among the training drones, not before', () => {
    const r = rig(1)
    r.run(4.5)
    expect(r.said).toEqual([])
    r.run(1)
    expect(r.said).toEqual(['help.chargeMiss'])
  })

  it('past them: in a fight only, three times at most', () => {
    const r = rig(5)
    r.run(60)
    expect(r.said).toEqual([])
    hud.combat = true
    r.run(200)
    expect(r.said).toEqual(['help.chargeMiss', 'help.chargeMiss', 'help.chargeMiss'])
  })

  it('never once he has let one go or popped a drone, nor in the duel, the boss fight or another mission', () => {
    hud.combat = true
    const fired = rig(5)
    fired.m.charged = true
    const popped = rig(5)
    ;(popped.m.training as { done: Set<string> }).done.add('charge')
    const duel = rig(2)
    duel.m.duelOn = () => true
    const boss = rig(5)
    boss.m.bossStarted = true
    const other = rig(5, { tutorial: false })
    for (const r of [fired, popped, duel, boss, other]) {
      r.run(60)
      expect(r.said).toEqual([])
    }
  })
})
