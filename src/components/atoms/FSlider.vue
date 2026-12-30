<script setup lang="ts">
import { computed } from 'vue'

interface Props {
  modelValue: number
  min?: number
  max?: number
  step?: number
  label?: string
}

const props = withDefaults(defineProps<Props>(), {
  modelValue: 50,
  min: 0,
  max: 100,
  step: 1
})

const emit = defineEmits(['update:modelValue'])

const progress = computed(() => {
  return ((props.modelValue - props.min) / (props.max - props.min)) * 100
})

const updateValue = (event: Event) => {
  const target = event.target as HTMLInputElement
  emit('update:modelValue', Number(target.value))
}
</script>

<template lang="pug">
  div.f-slider-container
    //- Label (Optional)
    div.slider-label(v-if="label") {{ label }}

    div.f-slider__row
      //- The track: a gold-rimmed groove.
      div.f-slider__track
        //- The gold in it.
        div.f-slider__fill(:style="{ width: `${progress}%` }")

      //- Native Input (Invisible but functional)
      input.f-slider__input(
        type="range"
        :min="min"
        :max="max"
        :step="step"
        :value="modelValue"
        @input="updateValue"
      )

      //- The knob (only its look).
      div.thumb-visual(:style="{ left: `calc(${progress}% - var(--fsl-thumb) / 2)` }")
</template>

<style scoped lang="sass">
@use '@/assets/css/kit' as *
.slider-label
  margin-bottom: 0.35rem
  text-align: start
  font-size: clamp(0.8rem, 3.2vw, 1.05rem)
  font-weight: 700
  +cream
  color: var(--ui-gold-hi)

.f-slider-container
  width: 100%
  margin-inline: auto
  // Thumb size drives the row height, the track height AND the left offset, so
  // all three stay in sync at any viewport instead of a hard-coded 40px.
  --fsl-thumb: clamp(2rem, 9vw, 2.5rem)
  padding-block: clamp(0.4rem, 2vw, 1rem)
  -webkit-tap-highlight-color: transparent

.f-slider__row
  position: relative
  display: flex
  align-items: center
  height: var(--fsl-thumb)

.f-slider__track
  position: absolute
  inset: 0
  margin-block: auto
  height: calc(var(--fsl-thumb) * 0.56)
  box-sizing: border-box
  padding: calc(var(--fsl-thumb) * 0.13) calc(var(--fsl-thumb) * 0.16)
  +part('groove', 40, 60, 40, 60, calc(var(--fsl-thumb) * 0.56 / 120))

.f-slider__fill
  height: 100%
  transition: width 75ms
  background: linear-gradient(180deg, #ffd76a 0, #efb02c 50%, #cf8f1e 50%, #cf8f1e 100%)
  clip-path: polygon(calc(var(--fsl-thumb) * 0.13) 0, 100% 0, 100% 100%, calc(var(--fsl-thumb) * 0.13) 100%, 0 50%)

.f-slider__input
  position: absolute
  inset: 0
  z-index: 10
  width: 100%
  height: var(--fsl-thumb)
  opacity: 0
  cursor: pointer
  touch-action: manipulation
  &:focus-visible + .thumb-visual
    +focus

.thumb-visual
  position: absolute
  width: var(--fsl-thumb)
  height: var(--fsl-thumb)
  pointer-events: none
  background: art('thumb') center / contain no-repeat

/* Ensure the native range covers the whole area for better hitboxes */
input[type="range"]
  -webkit-appearance: none
  background: transparent

  &::-webkit-slider-thumb
    -webkit-appearance: none
    width: var(--fsl-thumb)
    height: var(--fsl-thumb)
    cursor: pointer

  &::-moz-range-thumb
    width: var(--fsl-thumb)
    height: var(--fsl-thumb)
    cursor: pointer
    border: none
    background: transparent
</style>
