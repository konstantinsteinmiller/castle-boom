<template lang="pug">
  FModal(:model-value="open" :title="r ? t(r.won ? 'battle.won' : 'battle.lost') : ''" :tone="r?.won ? 'blue' : 'red'" :is-closable="false")
    div.results(v-if="r")
      div.stars(v-if="r.won" role="img" :aria-label="t('results.stars', { n: r.stars })")
        span.star(v-for="i in 3" :key="i" :class="{ on: i <= r.stars }" :style="{ '--i': i }")
          GameIcon(:name="i <= r.stars ? 'star' : 'star-empty'")
      div.broken(v-else)
        GameIcon.ruin(name="ruin")
        span {{ t('results.broken') }}
        b {{ pct(r.broken) }}
      div.pay
        GameIcon.coin(name="coin")
        | +{{ fmt(shownCoins) }}
      div.rows
        div.row
          GameIcon.what(name="volley")
          span.k {{ t('results.volleys') }}
          span.v {{ r.volleys }}
        div.row
          GameIcon.what(name="helmet")
          span.k {{ t('results.felled') }}
          span.v {{ r.felled }}
        div.row
          GameIcon.what(name="stopped")
          span.k {{ t('results.shotDown') }}
          span.v {{ r.shotDown }}
      //- Where this fame places the player among everyone: nothing at all when
      //- there is no honest number, and never after a defeat.
      div.rank(v-if="leaderboardEnabled && r.won")
        RankBadge(:score="lifetimeFame()")
    template(#footer)
      div.actions
        //- Poki (`platformPolicy.freeOptionFirst`): the free Continue leads and is
        //- never smaller than the rewarded offer: an invisible copy of the
        //- offer's label sizes it, in every language.
        FButton(v-if="freeFirst" type="primary" icon="forward" :size="pairSize" @click="done")
          span.free-label
            span {{ t('continue') }}
            span.sizer(v-if="offer" aria-hidden="true")
              TripleOffer(:amount="offerAmount")
        FButton(
          v-if="offer"
          type="offer"
          :size="pairSize"
          :emphasis="freeFirst ? 1 : 1.12"
          :attention="!freeFirst"
          :is-disabled="adInFlight"
          :aria-label="t('results.tripleAria', { n: offerAmount })"
          @click="triple"
        )
          TripleOffer(:amount="offerAmount")
        FButton(v-if="!freeFirst" type="primary" icon="forward" :label="t('continue')" @click="done")
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import FModal from '@/components/molecules/FModal.vue'
import FButton from '@/components/atoms/FButton.vue'
import GameIcon from '@/components/icons/GameIcon.vue'
import RankBadge from '@/components/molecules/RankBadge.vue'
import TripleOffer from '@/components/molecules/TripleOffer.vue'
import { flow, multiplyCoins } from '@/game/flow'
import { lifetimeFame } from '@/game/state/profile'
import { sfx } from '@/game/audio/sfx'
import { claimReward, canOfferReward, adInFlight } from '@/use/useAdGate'
import { leaderboardEnabled } from '@/use/useLeaderboard'
import { platformPolicy } from '@/platforms/capabilities'
import { isShortViewport, windowWidth } from '@/use/useUser'
import { formatCount } from '@/utils/localeNumber'
import { bcp47For } from '@/i18n/localeTag'

/** What the battle brought: stars, coins, what was done. Then the workshop. */
const { t, locale } = useI18n()
const open = computed(() => flow.modal === 'results')
const r = computed(() => flow.results)
const fmt = (n: number): string => formatCount(Math.round(n), locale.value)
const pct = (v: number): string => new Intl.NumberFormat(bcp47For(String(locale.value)), { style: 'percent', numberingSystem: 'latn' }).format(Math.min(1, v))

/** The ad pays this many times the battle's coins in all. */
const OFFER_MUL = 3
const tripled = ref(false)
const freeFirst = platformPolicy.freeOptionFirst
const offer = computed(() => !!(r.value && canOfferReward.value && !tripled.value && r.value.coins > 0))
const offerAmount = computed(() => fmt((r.value?.coins ?? 0) * OFFER_MUL))
/** Two equal buttons in a tight landscape take the small size, to stay on one row. */
const pairSize = computed(() => (freeFirst && offer.value && isShortViewport.value && windowWidth.value < 800 ? 'sm' : undefined))
const triple = (): Promise<unknown> => claimReward(() => { tripled.value = true; multiplyCoins(OFFER_MUL) })

// The coins count up, from nothing or from what stood there before the offer.
const shownCoins = ref(0)
let raf = 0
const countTo = (to: number): void => {
  cancelAnimationFrame(raf)
  const from = shownCoins.value, t0 = performance.now()
  const step = (now: number): void => {
    const k = Math.min(1, (now - t0) / 700)
    shownCoins.value = from + (to - from) * (1 - (1 - k) ** 3)
    if (k < 1) raf = requestAnimationFrame(step)
  }
  raf = requestAnimationFrame(step)
}
watch(() => [open.value, r.value?.coins] as const, ([o, coins], was) => {
  if (!o) return
  if (!was?.[0]) { tripled.value = false; shownCoins.value = 0 }
  if (coins) { countTo(coins); sfx('coins') }
})

const done = (): void => { flow.modal = 'workshop' }
// Enter or Space continues, as a keyboard player expects.
const onKey = (e: KeyboardEvent): void => {
  if (!open.value || e.repeat || adInFlight.value) return
  if (e.code !== 'Enter' && e.code !== 'NumpadEnter' && e.code !== 'Space') return
  if ((e.target as HTMLElement | null)?.closest?.('button')) return
  e.preventDefault()
  e.stopPropagation()
  done()
}
onMounted(() => window.addEventListener('keydown', onKey, true))
onUnmounted(() => { window.removeEventListener('keydown', onKey, true); cancelAnimationFrame(raf) })
</script>

<style scoped lang="sass">
@use '@/assets/css/kit' as *
.results
  display: flex
  flex-direction: column
  align-items: center
  gap: clamp(8px, 2vmin, 14px)
  min-width: min(74vw, 340px)
  color: var(--ui-text)
  font-family: var(--font-ui)
.stars
  display: flex
  gap: 6px
.star
  width: clamp(48px, 12vmin, 74px)
  height: clamp(48px, 12vmin, 74px)
  filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.5))
  animation: star-in 0.4s cubic-bezier(0.2, 1.8, 0.4, 1) calc(var(--i) * 0.16s) both
  &:nth-child(2)
    translate: 0 -14%
    scale: 1.16
.broken
  display: flex
  gap: 0.5em
  align-items: center
  font-weight: 700
  font-size: clamp(15px, 3.4vmin, 20px)
  +cream
  b
    color: var(--ui-gold-hi)
    font-size: 1.5em
.broken .ruin
  width: 3.2em
  height: 3.2em
.pay
  display: inline-flex
  align-items: center
  gap: 0.25em
  padding: 0.24em 0.8em
  font-weight: 700
  font-size: clamp(26px, 6.6vmin, 42px)
  line-height: 1.1
  +tag('navy', 0.4em)
  +on-gold
  color: var(--ui-gold-hi)
.pay .coin
  width: 1.15em
  height: 1.15em
.rows
  display: flex
  flex-direction: column
  gap: 2px
  align-self: stretch
  padding: clamp(12px, 2.6vmin, 18px) clamp(16px, 3.4vmin, 24px)
  +card
.row
  display: flex
  align-items: center
  gap: 0.6em
  min-height: 2em
  font-size: max(var(--type-min), clamp(14px, 2.9vmin, 17px))
.row + .row
  border-top: 1px solid rgba(94, 58, 26, 0.28)
.row .what
  width: 1.9em
  height: 1.9em
.k
  flex: 1
  text-align: start
  color: var(--ui-on-soft)
.v
  font-weight: 700
  font-size: 1.15em
.rank
  display: flex
  justify-content: center
  &:empty
    display: none
.actions
  display: flex
  flex-wrap: wrap
  gap: 10px
  justify-content: center
// Poki: the free button's label shares one grid cell with an invisible copy of
// the rewarded label, so the free button is at least as wide as the offer.
.free-label
  display: inline-grid
  justify-items: center
  align-items: center
  > *
    grid-area: 1 / 1
.sizer
  visibility: hidden
// Short landscape: stars and coins beside the numbers.
@media (max-height: 460px) and (min-aspect-ratio: 4/3)
  .results
    display: grid
    grid-template-columns: auto 1fr
    column-gap: 18px
    min-width: min(80vw, 540px)
  .rows
    grid-column: 2
    grid-row: 1 / span 2
    align-self: center
  .rank
    grid-column: 1 / -1
@keyframes star-in
  from
    transform: scale(0)
    opacity: 0
@media (prefers-reduced-motion: reduce)
  .star
    animation: none
</style>
