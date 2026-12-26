// @vitest-environment jsdom
// The Chip Lab card (ChipGain.vue): a Skill Chip gained shows as a plate over
// the controls, counts on while it is up, and leaves after seconds of play.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { mount, type VueWrapper } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/i18n/locales/en'
import { hud, tickHud } from '@/game/state/hud'
import { chipGain, pushChips } from '@/game/state/screenFx'
import { profile } from '@/game/state/profile'
import ChipGain from '@/components/hud/ChipGain.vue'

vi.mock('@/game/boot', () => ({ input: { device: 'touch' }, currentMission: () => null }))

let w: VueWrapper | null = null
afterEach(() => { w?.unmount(); w = null })
const open = (): VueWrapper => {
  hud.phase = 'play'
  profile.level = 3
  profile.hero.bonusChips = 0
  profile.hero.skills = {}
  w = mount(ChipGain, { global: { plugins: [createI18n({ legacy: false, locale: 'en', messages: { en } })], stubs: { Transition: false } } })
  return w
}
const wait = async (s: number): Promise<void> => {
  for (let t = 0; t < s; t += 0.1) tickHud(0.1)
  await nextTick()
}

describe('the Chip Lab card', () => {
  it('shows what came and what waits for the lab, and counts on while it is up', async () => {
    const c = open()
    expect(c.find('.chip-gain').exists()).toBe(false)
    pushChips(1)
    await nextTick()
    expect(c.get('.chip-gain').text()).toBe('Chip LabSkill Chips: 2+1')
    expect(c.get('.chip-gain').attributes('role')).toBe('status')
    await wait(3)
    pushChips(1)
    await wait(3)
    expect(c.get('.cg-plus').text()).toBe('+2')
    await wait(3)
    expect(chipGain.n).toBe(0)
  })

  it('holds its time while the game is not in play', async () => {
    open()
    pushChips(1)
    hud.phase = 'dead' as typeof hud.phase
    await wait(20)
    expect(chipGain.n).toBe(1)
  })
})
