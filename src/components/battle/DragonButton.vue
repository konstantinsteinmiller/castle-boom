<template lang="pug">
  button.dragon(
    v-if="hud.dragon > 0" type="button" :class="{ full, rest: resting, off: hud.drawing, no: refused, up: rising }"
    :aria-label="hud.drawing ? t('cancel') : t('dragon.call', { n: percent })"
    @pointerdown.stop.prevent="press" @click="byKey" @contextmenu.prevent
  )
    span.body
      GameIcon.ico(v-if="hud.drawing" name="close")
      template(v-else)
        //- He fills with colour from his feet up: that is the meter.
        GameIcon.ico.cold(name="dragon")
        span.lit(:style="{ clipPath: `inset(${(1 - level) * 100}% -20% -10% -20%)` }")
          GameIcon.ico(name="dragon")
    span.gauge(v-if="!hud.drawing" aria-hidden="true")
      span.well
        span.left(:style="{ transform: `scaleX(${hud.meter})` }")
      GameIcon.flame(name="dragonfire")
    KeyCap.kc(v-if="desk && !hud.drawing" code="KeyF")
    //- Great blows in a row: each fills him more.
    Transition(name="pop")
      span.combo(v-if="hud.combo > 1 && !hud.drawing" :key="hud.combo" aria-hidden="true") ×{{ hud.combo }}
    span.tap(v-if="lesson === 'dragon'" :class="{ desk }")
      InputGlyph(v-if="desk" kind="mouse" :click="true" :no-key="true")
      InputGlyph(v-else kind="finger" mode="tap")
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import GameIcon from '@/components/icons/GameIcon.vue'
import InputGlyph from '@/components/hud/InputGlyph.vue'
import KeyCap from '@/components/hud/KeyCap.vue'
import { hud } from '@/game/battle/hud'
import { device, pressDragon } from '@/game/battle/input'
import { lesson } from '@/game/state/lessons'
import { bcp47For } from '@/i18n/localeTag'

/** The dragon beside our gun: how full of fire he is, and the call to fly. Pressed too early he shakes his head. */
const { t, locale } = useI18n()
const desk = computed(() => device.value === 'mouse')
const full = computed(() => hud.meter >= 1)
/** (The painting has some air above and below him.) */
const level = computed(() => hud.meter >= 1 ? 1 : 0.06 + hud.meter * 0.84)
const resting = computed(() => hud.phase !== 'aim' && !hud.drawing)
const percent = computed(() => new Intl.NumberFormat(bcp47For(String(locale.value)), { style: 'percent', numberingSystem: 'latn' }).format(Math.floor(hud.meter * 100) / 100))
const press = (e: PointerEvent): void => { if (e.button === 0) pressDragon() }
/** (A screen reader's press has no pointer.) */
const byKey = (e: MouseEvent): void => { if (e.detail === 0) pressDragon() }

const refused = ref(false), rising = ref(false)
const timers = new Map<Ref<boolean>, ReturnType<typeof setTimeout>>()
const once = (r: Ref<boolean>, ms: number): void => {
  r.value = false
  clearTimeout(timers.get(r))
  requestAnimationFrame(() => { r.value = true; timers.set(r, setTimeout(() => { r.value = false }, ms)) })
}
watch(() => hud.dragonNoId, () => once(refused, 420))
watch(() => hud.meter, (now, was) => { if (now > was + 0.01) once(rising, 520) })
onUnmounted(() => timers.forEach(clearTimeout))
</script>

<style scoped lang="sass">
@use '@/assets/css/kit' as *
.dragon
  position: relative
  display: block
  width: clamp(68px, 18vmin, 112px)
  padding: 0
  border: 0
  background: none
  pointer-events: auto
  touch-action: none
  -webkit-tap-highlight-color: transparent
  -webkit-touch-callout: none
  user-select: none
  &:focus
    outline: none
.body
  position: relative
  display: grid
  place-items: center
  width: 100%
  aspect-ratio: 1
  box-sizing: border-box
  transition: scale 0.12s ease-out, opacity 0.2s
  +square('sq-navy')
  .rest &
    scale: 0.9
    opacity: 0.8
  .full &
    +swap('sq-gold')
  .full:not(.rest) &
    animation: call 1.3s ease-in-out infinite
  .off &
    +swap('sq-red')
  .up &
    animation: rise 0.5s cubic-bezier(0.2, 1.8, 0.4, 1)
  .no &
    +swap('sq-red')
    animation: no 0.4s ease-out
  .dragon:active &
    scale: 0.91
    filter: brightness(0.86)
  .dragon:focus-visible &
    +focus
.ico
  width: 74%
  height: 74%
  grid-area: 1 / 1
// Not yet: only his shape.
.cold
  filter: grayscale(1) brightness(0.52)
.lit
  position: absolute
  inset: 0
  display: grid
  place-items: center
  transition: clip-path 0.7s cubic-bezier(0.3, 1.2, 0.5, 1)
.gauge
  --h: clamp(9px, 2.1vmin, 14px)
  position: relative
  display: block
  height: calc(var(--h) * 1.514)
  margin: -9% 2% 0 8%
  +bar(calc(var(--h) * 1.514))
.well
  position: absolute
  inset: calc(var(--h) * 0.257) calc(var(--h) * 0.3)
  overflow: hidden
  +well-cut(calc(var(--h) * 0.36))
.left
  position: absolute
  inset: 0
  transform-origin: left
  background: facets(#ff8a1e)
  transition: transform 0.7s cubic-bezier(0.3, 1.2, 0.5, 1)
  .full &
    background: facets(#ffc62e)
.flame
  position: absolute
  left: -13%
  top: 50%
  width: 34%
  height: auto
  aspect-ratio: 1
  translate: 0 -54%
  rotate: -90deg
.kc
  position: absolute
  right: -4%
  top: -6%
  font-size: clamp(10px, 2.1vmin, 14px)
.combo
  position: absolute
  left: 82%
  top: 12%
  rotate: -5deg
  padding: 0.1em 0.7em 0.14em
  font-family: var(--font-ui)
  font-weight: 700
  font-size: clamp(18px, 4.6vmin, 32px)
  line-height: 1.1
  +plate('red', 1.4em)
  +on-gold
// The fingertip on him.
.tap
  position: absolute
  left: 50%
  top: 40%
  width: 88%
  aspect-ratio: 140 / 130
  translate: -50% -12%
  pointer-events: none
  &.desk
    left: 104%
    top: 12%
    translate: 0 0
.pop-enter-active
  transition: transform 0.28s cubic-bezier(0.2, 1.9, 0.4, 1)
.pop-leave-active
  position: absolute
  transition: opacity 0.15s
.pop-enter-from
  transform: scale(0.2)
.pop-leave-to
  opacity: 0
@keyframes call
  50%
    transform: scale(1.08)
@keyframes rise
  40%
    transform: scale(1.12)
@keyframes no
  20%, 60%
    translate: -6px 0
  40%, 80%
    translate: 6px 0
@media (prefers-reduced-motion: reduce)
  .full:not(.rest) .body, .up .body, .no .body
    animation: none
</style>
