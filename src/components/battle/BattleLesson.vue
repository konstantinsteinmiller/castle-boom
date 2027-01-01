<template lang="pug">
  div.lesson-layer
    //- On the shot itself, or the tower for the harpoon: a finger (or the mouse) that taps it.
    div.on-shot(ref="shotEl" v-show="onShot")
      div.tap(v-if="onShot" role="img" :aria-label="t(`lesson.${lesson}`)")
        InputGlyph(v-if="touch" kind="finger" mode="tap")
        InputGlyph(v-else kind="mouse" :click="true" :no-key="true")
    //- The dragon's line: the finger (or the held button) that draws it over the castle.
    Transition(name="ls")
      div.stroke(v-if="lesson === 'stroke'" role="img" :aria-label="t('lesson.stroke')")
        svg.lane(viewBox="0 0 300 90" aria-hidden="true")
          path.ink(d="M22 62 C90 18 210 18 268 50 M248 28 L272 52 L240 66")
          path.pen(d="M22 62 C90 18 210 18 268 50 M248 28 L272 52 L240 66")
        div.ride
          div.hand(:class="{ touch }")
            InputGlyph(v-if="touch" kind="finger" mode="hold")
            InputGlyph(v-else kind="mouse" :hold="true" :no-key="true")
    Transition(name="ls")
      div.card(v-if="lesson === 'aim' || (lesson === 'fire' && !touch)" :key="lesson" role="img" :aria-label="t(`lesson.${lesson}`)" :class="{ hit: flashing, touch, beside: hud.dragon > 0 }")
        template(v-if="lesson === 'aim'")
          InputGlyph.g(v-if="touch" kind="infinity")
          InputGlyph.g(v-else kind="mouse" :move="true" button="none" :no-key="true")
        template(v-else)
          //- (On a touch screen the finger is on the button itself: `FireButton`.)
          InputGlyph.g(kind="mouse" :click="true")
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import InputGlyph from '@/components/hud/InputGlyph.vue'
import { hud, link } from '@/game/battle/hud'
import { device } from '@/game/battle/input'
import { flash, lesson } from '@/game/state/lessons'

/** The glyph of the move the player has not learned yet, where it is made. No words. */
const { t } = useI18n()
const touch = computed(() => device.value === 'touch')
const onShot = computed(() => lesson.value === 'guard' || lesson.value === 'return' || lesson.value === 'harpoon')
const shotEl = ref<HTMLElement | null>(null)
onMounted(() => { link.shotEl = shotEl.value })
onUnmounted(() => { if (link.shotEl === shotEl.value) link.shotEl = null; clearTimeout(timer) })
const flashing = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
watch(flash, () => {
  flashing.value = true
  clearTimeout(timer)
  timer = setTimeout(() => { flashing.value = false }, 420)
})
</script>

<style scoped lang="sass">
@use '@/assets/css/kit' as *
.lesson-layer
  position: absolute
  inset: 0
  pointer-events: none
.on-shot
  position: absolute
  left: 0
  top: 0
  width: 0
  height: 0
  opacity: 0
  will-change: transform
.tap
  position: absolute
  width: clamp(84px, 21vmin, 132px)
  aspect-ratio: 140 / 130
  // The fingertip on the shot.
  translate: -50% -12%
.stroke
  position: absolute
  left: 50%
  top: 42%
  width: clamp(200px, 56vmin, 420px)
  aspect-ratio: 300 / 90
  translate: -50% -50%
.lane
  position: absolute
  inset: 0
  overflow: visible
  path
    fill: none
    stroke-linecap: round
    stroke-linejoin: round
.ink
  stroke: #2a1a10
  stroke-width: 15
.pen
  stroke: #ffc62e
  stroke-width: 8
.ride
  position: absolute
  inset: 0
  animation: draw 2.2s cubic-bezier(0.45, 0, 0.35, 1) infinite
// (At the middle of the line: the ride takes it from end to end.)
.hand
  position: absolute
  left: 50%
  top: 30%
  width: 34%
  aspect-ratio: 140 / 130
  translate: -50% -12%
  &:not(.touch)
    translate: -50% -30%
.card
  position: absolute
  left: 50%
  bottom: calc(env(safe-area-inset-bottom, 0px) + clamp(74px, 17vmin, 128px))
  translate: -50% 0
  display: grid
  // (The card's own room and no more: a mouse with its key beside it is wide.)
  grid-template: minmax(0, 1fr) / minmax(0, 1fr)
  place-items: center
  box-sizing: border-box
  width: clamp(130px, 34vmin, 210px)
  height: clamp(100px, 25vmin, 156px)
  padding: clamp(10px, 2.4vmin, 18px)
  +tag('navy', clamp(12px, 2.8vmin, 20px))
  &.hit
    +swap('sq-green')
.g
  max-width: 100%
  max-height: 100%
  width: 100%
.ls-enter-active, .ls-leave-active
  transition: opacity 0.2s, scale 0.2s ease-out
.ls-enter-from, .ls-leave-to
  opacity: 0
  scale: 0.8
@keyframes draw
  0%, 12%
    transform: translate(-43%, 39%)
  30%
    transform: translate(-22%, 10%)
  50%
    transform: translate(0, 0)
  68%
    transform: translate(22%, 7%)
  84%, 100%
    transform: translate(40%, 28%)
@media (prefers-reduced-motion: reduce)
  .ride
    animation: none
// A phone on its side: the card stands beside the barrel, not over the castle.
@media (max-height: 460px)
  .card
    left: auto
    right: calc(env(safe-area-inset-right, 0px) + 12px)
    bottom: calc(env(safe-area-inset-bottom, 0px) + 12px)
    translate: none
    // The right thumb's corner is the button's.
    &.touch
      right: auto
      left: calc(var(--safe-left) + 12px)
      // (Beside the dragon's button, where there is one.)
      &.beside
        left: calc(var(--safe-left) + 24px + clamp(68px, 18vmin, 112px))
</style>
