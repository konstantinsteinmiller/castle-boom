<template lang="pug">
  //- "Press it once": a gold arrow driving down onto a bar, over and over, the
  //- bar giving under it and two ticks thrown off — one press, not a hold
  //- (playtest 2026-10-07: under the bouncing arrows players tapped the shield
  //- once and wondered why it only flickered).
  div.press-cue(aria-hidden="true")
    CueArrow.arrow
    div.base
      svg.ticks(viewBox="0 0 48 16")
        path(d="M5 6 L1 1.5 M43 6 L47 1.5")
      svg.bar(viewBox="0 0 48 16")
        rect(x="7" y="6" width="34" height="7" rx="3.5")
</template>

<script setup lang="ts">
import CueArrow from './CueArrow.vue'
</script>

<style scoped lang="sass">
.press-cue
  display: flex
  flex-direction: column
  align-items: center
.arrow
  width: 74%
  animation: press-arrow 1s infinite
// The bar and the ticks are drawings of their own: squeezing one or fading the
// other repaints nothing.
.base
  position: relative
  width: 100%
  aspect-ratio: 48 / 16
  margin-top: 9%
  svg
    position: absolute
    inset: 0
    width: 100%
    height: 100%
    overflow: visible
.bar
  fill: #ffcf4a
  stroke: #141a33
  stroke-width: 6
  stroke-linejoin: round
  paint-order: stroke
  transform-origin: 50% 81%
  animation: press-bar 1s ease-out infinite
.ticks
  fill: none
  stroke: #ffe07a
  stroke-width: 2.6
  stroke-linecap: round
  animation: press-ticks 1s ease-out infinite
// It hangs, drops onto the bar, rests there a moment and rises again.
@keyframes press-arrow
  0%, 22%
    transform: translateY(-14%)
    animation-timing-function: cubic-bezier(0.6, 0, 0.9, 0.4)
  42%, 58%
    transform: translateY(12%)
    animation-timing-function: cubic-bezier(0.3, 0, 0.3, 1)
  100%
    transform: translateY(-14%)
@keyframes press-bar
  0%, 40%, 72%, 100%
    transform: scaleY(1)
  46%, 58%
    transform: scaleY(0.6)
@keyframes press-ticks
  0%, 40%
    opacity: 0
  46%, 56%
    opacity: 1
  78%, 100%
    opacity: 0
@media (prefers-reduced-motion: reduce)
  .arrow, .bar, .ticks
    animation: none
</style>
