import { registerCheat as register } from '@/use/devCheats'
import { currentBattle } from './boot'
import { startBattle } from './flow'
import { markCheated, profile, saveProfile } from './state/profile'

/**
 * Dev cheats. They only fire when cheats are enabled: `localStorage.cheat =
 * 'true'` plus a reload (see `useCheats`), so a shipped build keeps them
 * behind DevTools. All sit on ctrl+shift+alt, which no game control uses.
 */
/** Any cheat marks the save: it never posts a leaderboard score again. */
const registerCheat = (shortcut: string, label: string, fn: () => void): void =>
  register(shortcut, label, () => {
    markCheated()
    fn()
    saveProfile()
  })

export const registerGameCheats = (): void => {
  registerCheat('ctrl+shift+alt+b', '+1000 coins', () => { profile.coins += 1000 })
  registerCheat('ctrl+shift+alt+n', 'next castle', () => { profile.castle++; void startBattle() })
  registerCheat('ctrl+shift+alt+k', 'lose the battle', () => currentBattle()?.surrender())
}
