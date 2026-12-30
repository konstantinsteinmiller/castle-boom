// @vitest-environment jsdom
// ─── Poki: the free choice comes first, and is never the smaller one ─────────
//
// Poki's monetization rules (integrate-poki REQUIREMENTS §3): "The free/standard
// continue must be in the primary position and equal or larger than the
// rewarded option." The results' offer (three times the coins) is wider than
// Continue in every language, so the Poki build turns the pair round through
// `platformPolicy.freeOptionFirst`; every other portal keeps its layout.
//
// Pinned per policy: the DOM order of the footer buttons (DOM, not a CSS
// `order`, so keyboard and screen-reader order match what is seen), the
// invisible, aria-hidden copy of the rewarded label that sizes the free button,
// and the small size the equal pair takes in a tight landscape (Poki's 640×360)
// so it stays on one row instead of pushing the stats into a scroll.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/i18n/locales/en'

enableAutoUnmount(afterEach)

const i18n = () => createI18n({ legacy: false, locale: 'en', messages: { en } })

// FModal teleports and plays sounds; FButton pulls the icon set. Neither is
// what is under test: render the slots, and each button as its label + icon.
const stubs = {
  FModal: { template: '<div class="fmodal"><slot /><slot name="footer" /></div>' },
  FButton: {
    props: ['label', 'type', 'icon', 'isDisabled', 'size', 'emphasis'],
    template: `<button class="fb" :data-icon="icon" :data-size="size || 'md'"><slot>{{ label }}</slot></button>`
  },
  GameIcon: true,
  RankBadge: true
}

const mockCommon = async (freeOptionFirst: boolean) => {
  vi.resetModules()
  const { ref, reactive } = await import('vue')
  vi.doMock('@/platforms/capabilities', () => ({ platformPolicy: { freeOptionFirst, devTools: true } }))
  vi.doMock('@/use/useAdGate', () => ({ claimReward: vi.fn(), canOfferReward: ref(true), adInFlight: ref(false) }))
  return { ref, reactive }
}

const mountResults = async (freeOptionFirst: boolean, success = true, viewport = { short: false, width: 1280 }) => {
  const { ref, reactive } = await mockCommon(freeOptionFirst)
  vi.doMock('@/use/useUser', () => ({ isShortViewport: ref(viewport.short), windowWidth: ref(viewport.width) }))
  vi.doMock('@/game/flow', () => ({
    multiplyCoins: vi.fn(),
    flow: reactive({ modal: 'results', results: { won: success, castle: 1, stars: 2, volleys: 7, felled: 1, shotDown: 3, fort01: 0.6, broken: success ? 1 : 0.4, coins: success ? 120 : 0, next: 2 } })
  }))
  vi.doMock('@/game/state/profile', () => ({ profile: { coins: 0 }, lifetimeFame: () => 0 }))
  vi.doMock('@/use/useLeaderboard', () => ({ leaderboardEnabled: false }))
  vi.doMock('@/components/molecules/RankBadge.vue', () => ({ default: { template: '<i />' } }))
  const { default: ResultsModal } = await import('@/components/modals/ResultsModal.vue')
  return mount(ResultsModal, { global: { plugins: [i18n()], stubs } })
}

// The result screen's offer is drawn by its own badge (`TripleOffer`), not by
// FButton's glyph: it reads as 'video' here all the same.
const order = (w: Awaited<ReturnType<typeof mountResults>>) =>
  w.findAll('button.fb').map((b) => (b.attributes('data-icon') ?? 'video'))

describe('result screen', () => {
  it('Poki: Continue first, sized by an invisible copy of the rewarded label', async () => {
    const w = await mountResults(true)
    expect(order(w)).toEqual(['forward', 'video'])
    const [cont, double] = w.findAll('button.fb')
    const sizer = cont!.find('.sizer')
    expect(sizer.exists()).toBe(true)
    expect(sizer.attributes('aria-hidden')).toBe('true')
    expect(sizer.text()).toBe(double!.text())
    // …and the whole offer, badge included, not just its words.
    expect(sizer.find('.triple-offer').exists()).toBe(true)
    // The visible label is still just "Continue".
    expect(cont!.find('.free-label > span:first-child').text()).toBe(en.continue)
  })

  it('Poki: no coins, nothing to multiply: Continue stands alone with no sizer', async () => {
    const w = await mountResults(true, false)
    expect(order(w)).toEqual(['forward'])
    expect(w.find('.sizer').exists()).toBe(false)
  })

  it('Poki: in a tight landscape (640×360) the pair takes the small size, so it stays on one row', async () => {
    const tight = await mountResults(true, true, { short: true, width: 640 })
    expect(tight.findAll('button.fb').map((b) => b.attributes('data-size'))).toEqual(['sm', 'sm'])
    const wide = await mountResults(true, true, { short: true, width: 844 })
    expect(wide.findAll('button.fb').map((b) => b.attributes('data-size'))).toEqual(['md', 'md'])
  })

  it('every other portal keeps its layout (offer first)', async () => {
    const w = await mountResults(false)
    expect(order(w)).toEqual(['video', 'forward'])
    expect(w.find('.sizer').exists()).toBe(false)
  })
})

describe('the result screen\'s rewarded offer', () => {
  it('offers ×3 coins: the badge shows the tripled total and the ×3 sticker', async () => {
    const w = await mountResults(false)
    const offer = w.findAll('button.fb')[0]!
    expect(offer.find('.x3').text()).toBe('×3')
    expect(offer.find('.amount').text()).toContain('360')
    expect(offer.find('.what').text()).toBe(en.results.triple)
  })
})
