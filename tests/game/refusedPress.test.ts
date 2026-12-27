// @vitest-environment jsdom
// (Playtest 2026-12-25) One player pressed the gel key 11 times and the third
// weapon key nine times: at full health the gel answered with a sound only, a
// key with no weapon behind it with nothing at all. Every press refused in
// play now shakes its button (`hud.refused`), by key as by finger, and says
// why where no button can show it.

import { beforeEach, describe, expect, it, vi } from 'vitest'

const heard: string[] = []
vi.mock('@/game/audio/sfx', () => ({ sfx: (n: string) => { heard.push(n) } }))
vi.mock('@/use/useAds', () => ({ showMidgameAd: async () => {} }))
vi.mock('@/use/useAdGate', () => ({ canShowInterstitial: () => false, markInterstitialShown: () => {} }))
vi.mock('@/use/useCrazyGames', () => ({ triggerHappytime: () => {} }))
vi.mock('@/game/engine/app', () => ({ app: { setMode: () => {}, setWanted: () => {} } }))
import { Mission } from '@/game/sim/mission'
import { profile } from '@/game/state/profile'
import { hud, hudEvents } from '@/game/state/hud'

type M = { useTank(): boolean; fireWeapon(i: 0 | 1): void; fireBorrowed(): void }
const mission = (over: Record<string, unknown> = {}): M => Object.assign(Object.create(Mission.prototype) as Record<string, unknown>, {
  combat: { hp: 100, maxHp: 100, dead: false, power: 50, maxPower: 50 },
  fumble: { panicking: false }, walk: null, lessons: { gelLive: false },
  borrowed: { slot: { id: '', shots: 0 } },
  muzzle: () => [0, 1, 0], aimDir: () => [0, 0, 1, null],
  ...over
}) as unknown as M
const said = (): string[] => hudEvents.splice(0).flatMap(e => (e.t === 'toast' ? [e.key] : []))

describe('a press the game cannot grant is answered', () => {
  beforeEach(() => {
    heard.length = 0
    hudEvents.length = 0
    hud.phase = 'play'
    profile.hero.slots = ['', '']
  })

  it('the gel: none left, and health full already', () => {
    const n = hud.refused.n
    profile.inv.tanks = 0
    mission({ combat: { hp: 10, maxHp: 100, dead: false } }).useTank()
    expect(said()).toEqual(['combat.noGel'])
    profile.inv.tanks = 2
    mission().useTank()
    expect(said()).toEqual(['combat.gelFull'])
    expect(profile.inv.tanks).toBe(2)
    expect(hud.refused).toEqual({ what: 'gel', n: n + 2 })
    expect(heard).toEqual(['denied', 'denied'])
  })

  it('a weapon key with no weapon behind it: 1, 2 and 3', () => {
    const n = hud.refused.n
    mission().fireWeapon(0)
    mission().fireWeapon(1)
    mission().fireBorrowed()
    expect(said()).toEqual(['combat.noWeapon', 'combat.noWeapon', 'combat.noWeapon'])
    expect(hud.refused).toEqual({ what: 'w2', n: n + 3 })
    expect(heard).toHaveLength(3)
  })

  it('a weapon cooling down shakes its button without words, one short of energy says so', () => {
    profile.hero.slots = ['scrapBurst', '']
    mission({ weapons: { use: () => 'cooldown', guardT: 0 } }).fireWeapon(0)
    expect(said()).toEqual([])
    expect(hud.refused.what).toBe('w0')
    mission({ weapons: { use: () => 'energy', guardT: 0 } }).fireWeapon(0)
    expect(said()).toEqual(['combat.noEnergy'])
  })

  it('out of play nothing is said', () => {
    const n = hud.refused.n
    hud.phase = 'beamOut'
    mission().fireWeapon(0)
    mission().fireBorrowed()
    mission().useTank()
    expect(said()).toEqual([])
    expect(hud.refused.n).toBe(n)
  })
})
