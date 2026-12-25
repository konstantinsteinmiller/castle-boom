<template lang="pug">
  canvas.frost(ref="el" :class="{ on }" aria-hidden="true")
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { addHudTicker, hudLive } from '@/game/state/hud'
import { paintFrost } from './frostRim'

/**
 * Flux frozen solid (the Frost Master's Absolute Zero): ice closes over the
 * screen's edge at once and breaks away as he thaws. Only on the page in the
 * levels where somebody can freeze him (`hud.frosty`); painted there once, in
 * an idle moment, and again only for a new screen size.
 */
const el = ref<HTMLCanvasElement | null>(null)
const on = ref(false)
let off: (() => void) | null = null
let sizes: ResizeObserver | null = null
let timer = 0

const paint = (): void => {
  const cv = el.value
  const c = cv?.getContext('2d')
  if (!cv || !c || !cv.clientWidth) return
  // (The screen's own pixels: ice is all fine lines)
  const px = Math.min(3, window.devicePixelRatio || 1)
  const [w, h] = [Math.round(cv.clientWidth * px), Math.round(cv.clientHeight * px)]
  if (cv.width === w && cv.height === h) return
  cv.width = w
  cv.height = h
  paintFrost(c, w, h)
}

onMounted(() => {
  sizes = new ResizeObserver(() => {
    window.clearTimeout(timer)
    timer = window.setTimeout(paint, 400)
  })
  if (el.value) sizes.observe(el.value)
  off = addHudTicker(() => {
    const now = hudLive.frozen
    if (now === on.value) return
    if (now) paint()
    on.value = now
  })
})
onUnmounted(() => {
  off?.()
  sizes?.disconnect()
  window.clearTimeout(timer)
})
</script>

<style scoped lang="sass">
.frost
  position: absolute
  inset: 0
  width: 100%
  height: 100%
  pointer-events: none
  opacity: 0
  // (Hidden, it is no layer at all)
  visibility: hidden
  transform: scale(1.16)
  transition: opacity 0.4s ease-in, transform 0.4s ease-in, visibility 0s 0.4s
  &.on
    opacity: 1
    visibility: visible
    transform: none
    transition: opacity 0.12s ease-out, transform 0.28s cubic-bezier(0.2, 1.3, 0.4, 1)
@media (prefers-reduced-motion: reduce)
  .frost, .frost.on
    transform: none
</style>
