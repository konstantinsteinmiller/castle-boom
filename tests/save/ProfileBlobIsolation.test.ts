// @vitest-environment jsdom
// ─── The profile and the save blob never share an object ────────────────────
//
// THE BUG THIS FILE EXISTS TO PREVENT:
//   a profile whose nested objects (`upgrades`, `stats`, `tips`) ARE the ones
//   inside the `castle_boom_state` blob edits the save in memory with every
//   shot, and the next UNRELATED write (a volume change, a leaderboard mark)
//   puts it all on disk: a checkpoint the game never took.
//
// The save model: the profile reaches the blob through `saveProfile` and
// nothing else, and a `loadProfile` without a save in between gives back what
// was stored.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { drainAndResetModules, drainPersist, holdGameState } from '../stubs/drainPersist'

const STATE_KEY = 'castle_boom_state'
const upgrades = () => ({ balls: 1, powder: 3, shell: 1, fort: 0, walls: 2, guard: 1, loot: 0 })
const stats = () => ({ fame: 900, stars: 7, volleys: 40, felled: 9, shotDown: 12, rally: 4, lost: 1, lostHere: 0, playSeconds: 800 })
const tips = () => ({ 'lesson:aim:mouse': 2 })
/** A save well into the game, on disk before the game boots. */
const stored = () => ({
  cb_castle: 5, cb_battles: 6, cb_coins: 340, cb_upgrades: upgrades(), cb_stats: stats(), cb_tutorial: tips(), cb_user_sound_volume: 0.7
})

const boot = async (save: object = stored()) => {
  localStorage.setItem(STATE_KEY, JSON.stringify(save))
  const gs = await holdGameState()
  const prof = await import('@/game/state/profile')
  const { default: useUser } = await import('@/use/useUser')
  prof.loadProfile()
  /** What is on disk now: the debounced blob write, flushed. */
  const onDisk = (): Record<string, any> => { gs.flushPersist(); return JSON.parse(localStorage.getItem(STATE_KEY) ?? '{}') }
  return { gs, prof, onDisk, changeVolume: (v: number) => useUser().setSettingValue('sound', v) }
}
const play = (prof: typeof import('@/game/state/profile')) => {
  const p = prof.profile
  p.upgrades.powder = 9
  p.stats.volleys += 5
  prof.countTip('lesson:fire:mouse')
}
const fields = (b: Record<string, any>) => [b.cb_upgrades, b.cb_stats, b.cb_tutorial]

describe('the profile never shares an object with the save blob', () => {
  beforeEach(() => drainAndResetModules())
  afterEach(() => drainPersist())

  it('an unsaved change stays off the disk, whatever else is written', async () => {
    const { gs, prof, onDisk, changeVolume } = await boot()
    play(prof)
    changeVolume(0.3)
    const disk = onDisk()
    expect(disk.cb_user_sound_volume).toBe(0.3)
    expect(fields(disk)).toEqual([upgrades(), stats(), tips()])
    expect(fields(gs.gameState.value)).toEqual([upgrades(), stats(), tips()])
  })

  it('saveProfile writes all of it, and hands the blob a copy', async () => {
    const { prof, onDisk, changeVolume } = await boot()
    play(prof)
    prof.saveProfile()
    prof.profile.upgrades.powder = 20
    changeVolume(0.2)
    const disk = onDisk()
    expect(disk).toMatchObject({ cb_castle: 5, cb_battles: 6, cb_coins: 340 })
    expect(fields(disk)).toEqual([{ ...upgrades(), powder: 9 }, { ...stats(), volleys: 45 }, { ...tips(), 'lesson:fire:mouse': 1 }])
  })

  it('a reload without a save gives back what was stored', async () => {
    const { prof } = await boot()
    play(prof)
    prof.loadProfile()
    expect([prof.profile.upgrades, prof.profile.stats, prof.profile.tips]).toEqual([upgrades(), stats(), tips()])
  })

  it('a partial or broken save loads as a whole one', async () => {
    const { prof } = await boot({ cb_castle: 'x', cb_coins: -5, cb_upgrades: { powder: 9999, walls: 'no' }, cb_stats: [1], cb_tutorial: null })
    const p = prof.profile
    expect([p.castle, p.battles, p.coins]).toEqual([1, 0, 0])
    const { UPGRADE_BY_ID } = await import('@/game/data/upgrades')
    expect(p.upgrades).toEqual({ balls: 0, powder: UPGRADE_BY_ID.powder.max, shell: 0, fort: 0, walls: 0, guard: 0, loot: 0 })
    expect(Object.values(p.stats)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0])
    expect(p.tips).toEqual({})
  })
})
