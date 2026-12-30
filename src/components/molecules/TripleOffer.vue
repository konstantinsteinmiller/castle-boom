<template lang="pug">
  //- The rewarded offer on the result screen: the big rewarded badge (reads as
  //- "watch a video" at a glance, in any language), what it
  //- gives in words and in coins, and a ×3 sticker. Also rendered invisibly
  //- inside the free Continue button on Poki, so that one is never smaller.
  span.triple-offer
    span.film(aria-hidden="true")
      RewardAdBadge.cam
    span.words
      span.what {{ t('results.triple') }}
      span.amount
        | +{{ amount }}
        GameIcon.nut(name="coin")
    span.x3(aria-hidden="true") ×3
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import GameIcon from '@/components/icons/GameIcon.vue'
import RewardAdBadge from '@/components/atoms/RewardAdBadge.vue'

defineProps<{
  /** The coins the offer would bring in total (already formatted). */
  amount: string
}>()

const { t } = useI18n()
</script>

<style scoped lang="sass">
@use '@/assets/css/kit' as *
.triple-offer
  position: relative
  display: inline-flex
  align-items: center
  gap: 0.5em
  text-align: left
  line-height: 1.05
// The clapper, big: "watch a video" reads at a glance.
.film
  flex: none
  animation: film-pulse 1.4s ease-in-out infinite
.cam
  font-size: 1.25em
.words
  display: flex
  flex-direction: column
  gap: 0.12em
.what
  font-size: 0.8em
.amount
  display: inline-flex
  align-items: center
  gap: 0.2em
  font-size: 1.15em
  color: var(--ui-gold-hi)
.words .nut
  width: 1.15em
  height: 1.15em
// The ×3: a gold tag inside the button.
.x3
  flex: none
  padding: 0.18em 0.42em
  font-size: 1.15em
  line-height: 1
  +tag('gold', 0.3em)
  +on-gold
  rotate: -6deg
  animation: x3-bob 1.1s ease-in-out infinite
@keyframes film-pulse
  50%
    transform: scale(1.1)
@keyframes x3-bob
  50%
    transform: scale(1.12)
@media (prefers-reduced-motion: reduce)
  .film, .x3
    animation: none
</style>
