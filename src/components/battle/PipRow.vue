<template lang="pug">
  div.pips(role="img" :aria-label="label" :class="[kind, { refused }]")
    span.pip(v-for="i in max" :key="i" :class="{ spent: i > left }")
      GameIcon(:name="kind === 'balls' ? 'ball' : 'swivel'")
</template>

<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue'
import GameIcon from '@/components/icons/GameIcon.vue'

/** Cannonballs of the volley, or the small guns: one that is loading stands back. A tap with none ready shakes it. */
const props = defineProps<{ kind: 'balls' | 'guard'; left: number; max: number; label: string; refusedId?: number }>()
const refused = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
watch(() => props.refusedId, () => {
  refused.value = false
  clearTimeout(timer)
  requestAnimationFrame(() => {
    refused.value = true
    timer = setTimeout(() => { refused.value = false }, 420)
  })
})
onUnmounted(() => clearTimeout(timer))
</script>

<style scoped lang="sass">
@use '@/assets/css/kit' as *
.pips
  display: flex
  gap: clamp(3px, 0.9vmin, 7px)
  padding: clamp(6px, 1.5vmin, 11px) clamp(11px, 2.6vmin, 19px)
  // Black iron on ivory.
  +row
  &.refused
    +tag('red', clamp(9px, 2vmin, 14px))
    animation: pip-no 0.4s ease-out
.pip
  width: clamp(22px, 5.2vmin, 35px)
  aspect-ratio: 1
  transition: scale 0.18s ease-out, opacity 0.18s
  &.spent
    scale: 0.62
    opacity: 0.34
@keyframes pip-no
  20%, 60%
    translate: -7px 0
  40%, 80%
    translate: 7px 0
@media (prefers-reduced-motion: reduce)
  .pips.refused
    animation: none
</style>
