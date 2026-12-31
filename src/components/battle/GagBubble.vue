<template lang="pug">
  div.gag(ref="el" aria-hidden="true" :class="{ paid: hud.gagPaid }")
    Transition(name="gag")
      div.bubble(v-if="hud.gag" :key="hud.gag")
        svg.tail(viewBox="0 0 40 34")
          path(d="M3 0 L12 32 L37 0")
        div.page
          img(:src="gagArt(hud.gag, hud.gagPaid)" alt="" draggable="false")
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { hud, link } from '@/game/battle/hud'
import { gagArt } from '@/game/battle/gags'

/** A speech bubble with a picture in it, over the king or beside our gunner. The battle moves it along. No words: a joke, nothing to know. */
const el = ref<HTMLElement | null>(null)
onMounted(() => { link.gagEl = el.value })
onBeforeUnmount(() => { if (link.gagEl === el.value) link.gagEl = null })
</script>

<style scoped lang="sass">
@use '@/assets/css/kit' as *
.gag
  position: absolute
  left: 0
  top: 0
  width: 0
  height: 0
  z-index: 4
  pointer-events: none
  --size: clamp(118px, 34vmin, 270px)
// Its tail's tip is over the head; the bubble leans out to the right of it.
.bubble
  position: absolute
  left: calc(var(--size) * -0.16)
  bottom: calc(var(--size) * 0.17)
  width: var(--size)
  height: var(--size)
  transform-origin: 16% 116%
.page
  position: absolute
  inset: 0
  display: grid
  place-items: center
  box-sizing: border-box
  padding: 9%
  +card
  img
    display: block
    width: 100%
    height: 100%
    min-height: 0
    object-fit: contain
    animation: gag-wag 0.55s ease-in-out 0.3s 3
.tail
  position: absolute
  z-index: 1
  left: 10%
  // (Over the card's lower edge, so that the two are one.)
  top: calc(100% - var(--size) * 0.045)
  width: 24%
  overflow: visible
  path
    fill: #f4e8cf
    stroke: #8a5a24
    stroke-width: 3.2
    stroke-linejoin: round
@keyframes gag-wag
  25%
    rotate: -5deg
  75%
    rotate: 5deg
.gag-enter-active
  transition: transform 0.3s cubic-bezier(0.2, 1.8, 0.4, 1), opacity 0.1s
.gag-leave-active
  transition: transform 0.16s ease-in, opacity 0.16s
.gag-enter-from, .gag-leave-to
  transform: scale(0.2)
  opacity: 0
@media (prefers-reduced-motion: reduce)
  .page img
    animation: none
  .gag-enter-from, .gag-leave-to
    transform: none
</style>
