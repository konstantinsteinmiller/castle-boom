<template lang="pug">
  div.stat-bar(
    role="progressbar"
    :aria-label="label"
    :aria-valuenow="Math.round(shown * 100)"
    aria-valuemin="0"
    aria-valuemax="100"
    :class="{ low: shown < 0.34, hit }"
    :style="{ '--sb': color }"
  )
    span.badge
      GameIcon(:name="icon")
      b.num(v-if="n") {{ n }}
    span.track
      span.well
        //- What was just lost stays pale for a moment, then drains.
        span.lost(:style="{ transform: `scaleX(${shown})` }")
        span.fill(:style="{ transform: `scaleX(${shown})` }")
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import GameIcon from '@/components/icons/GameIcon.vue'
import type { GameIconName } from '@/components/icons/iconNames'

/** The strength of a castle or a fort: its badge, and a bar that shows what the last hit took. */
const props = defineProps<{ icon: GameIconName; label: string; value: number; color: string; n?: number }>()
const shown = computed(() => Math.max(0, Math.min(1, props.value)))
const hit = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
watch(shown, (now, was) => {
  if (now >= was) return
  hit.value = true
  clearTimeout(timer)
  timer = setTimeout(() => { hit.value = false }, 260)
})
</script>

<style scoped lang="sass">
@use '@/assets/css/kit' as *
// `--h`: the height of the bar's well.
.stat-bar
  --h: clamp(11px, 2.4vmin, 17px)
  --badge: clamp(38px, 8.6vmin, 58px)
  display: flex
  align-items: center
  width: clamp(158px, 44vmin, 310px)
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.45))
  &.hit
    animation: sb-hit 0.24s ease-out
.badge
  position: relative
  z-index: 1
  flex: none
  display: grid
  place-items: center
  width: var(--badge)
  height: var(--badge)
  +medal('navy')
  .game-icon
    width: 70%
    height: 70%
.num
  position: absolute
  right: -6%
  bottom: -8%
  min-width: 1em
  padding: 0.12em 0.36em
  font-family: var(--font-ui)
  font-weight: 700
  font-size: max(var(--type-min), clamp(12px, 2.5vmin, 17px))
  line-height: 1
  text-align: center
  +tag('red', 0.3em)
  +cream
.track
  position: relative
  flex: 1
  height: calc(var(--h) * 1.514)
  margin-left: calc(var(--badge) * -0.22)
  +bar(calc(var(--h) * 1.514))
.well
  position: absolute
  inset: calc(var(--h) * 0.257) calc(var(--h) * 0.3)
  overflow: hidden
  +well-cut(calc(var(--h) * 0.36))
.fill, .lost
  position: absolute
  inset: 0
  transform-origin: left
.fill
  background: facets(var(--sb))
  transition: transform 0.12s ease-out
.lost
  background: #f7dfb0
  transition: transform 0.7s cubic-bezier(0.5, 0, 0.2, 1) 0.35s
// Low: a pale layer over it comes and goes (never the bar's own paint).
.low .fill::after
  content: ''
  position: absolute
  inset: 0
  background: #fff
  opacity: 0
  animation: sb-low 0.9s ease-in-out infinite
@keyframes sb-hit
  30%
    translate: -3px 1px
  65%
    translate: 3px -1px
@keyframes sb-low
  50%
    opacity: 0.38
@media (prefers-reduced-motion: reduce)
  .stat-bar.hit, .low .fill::after
    animation: none
</style>
