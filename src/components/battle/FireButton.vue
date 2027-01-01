<template lang="pug">
  button.fire(
    type="button" :class="{ rest: resting, now: hud.gold || hud.hook, hit: flashing }" :aria-label="t(lesson === 'fire' ? 'lesson.fire' : 'pause.label.fire')"
    @pointerdown.stop.prevent="press" @click="byKey" @contextmenu.prevent
  )
    span.body
      GameIcon.ico(:name="hud.hook ? 'harpoon' : 'cannon'")
    span.tap(v-if="lesson === 'fire'")
      InputGlyph(kind="finger" mode="tap")
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import GameIcon from '@/components/icons/GameIcon.vue'
import InputGlyph from '@/components/hud/InputGlyph.vue'
import { hud } from '@/game/battle/hud'
import { pressFire } from '@/game/battle/input'
import { flash, lesson } from '@/game/state/lessons'

/** The trigger on a touch screen, under the right thumb: the other one steers. In the enemy's turn it is the small guns', and after it the harpoon's. */
const { t } = useI18n()
const resting = computed(() => hud.phase === 'volley' || hud.phase === 'watch' || hud.phase === 'dragon' || (hud.phase === 'hook' && !hud.hook) || (hud.phase === 'enemy' && !hud.gold && !(hud.incoming && hud.guard > 0)))
const press = (e: PointerEvent): void => { if (e.button === 0) pressFire() }
/** (A screen reader's press has no pointer.) */
const byKey = (e: MouseEvent): void => { if (e.detail === 0) pressFire() }
const flashing = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
watch(flash, () => {
  if (hud.phase !== 'volley') return
  flashing.value = true
  clearTimeout(timer)
  timer = setTimeout(() => { flashing.value = false }, 420)
})
onUnmounted(() => clearTimeout(timer))
</script>

<style scoped lang="sass">
@use '@/assets/css/kit' as *
.fire
  position: relative
  display: block
  width: clamp(80px, 22vmin, 132px)
  aspect-ratio: 1
  padding: 0
  border: 0
  background: none
  pointer-events: auto
  // (Held down it must neither scroll, zoom nor open a menu.)
  touch-action: none
  -webkit-tap-highlight-color: transparent
  -webkit-touch-callout: none
  user-select: none
  &:focus
    outline: none
.body
  display: grid
  place-items: center
  width: 100%
  height: 100%
  box-sizing: border-box
  transition: scale 0.09s ease-out, opacity 0.15s
  +square('sq-red')
  .fire:active &
    scale: 0.91
    filter: brightness(0.86)
  .rest &
    +swap('sq-navy')
    scale: 0.9
    opacity: 0.72
  // Strike it back, or tear it down, now.
  .now &
    +swap('sq-gold')
    scale: 1.08
  .hit &
    +swap('sq-green')
  .fire:focus-visible &
    +focus
.ico
  width: 66%
  height: 66%
// The fingertip on the plate.
.tap
  position: absolute
  left: 50%
  top: 46%
  width: 78%
  aspect-ratio: 140 / 130
  translate: -50% -12%
  pointer-events: none
</style>
