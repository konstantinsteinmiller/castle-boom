<template lang="pug">
  canvas.flip(ref="el" :class="{ on }" aria-hidden="true")
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { addHudTicker, hudLive } from '@/game/state/hud'
import { paintFlip } from './flipRim'

/**
 * Flux's walk turned round (the Lodestone Golem's flip): its two poles close
 * over the screen's edge for as long as it lasts, and let go in the last
 * moment of it. Only on the page where somebody can do that (`hud.flippy`);
 * painted there once, and again only for a new screen size.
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
  // (The screen's own pixels: it is all fine lines)
  const px = Math.min(3, window.devicePixelRatio || 1)
  const [w, h] = [Math.round(cv.clientWidth * px), Math.round(cv.clientHeight * px)]
  if (cv.width === w && cv.height === h) return
  cv.width = w
  cv.height = h
  paintFlip(c, w, h, Math.min(cv.clientWidth, cv.clientHeight) < 500)
}

onMounted(() => {
  sizes = new ResizeObserver(() => {
    window.clearTimeout(timer)
    timer = window.setTimeout(paint, 400)
  })
  if (el.value) sizes.observe(el.value)
  off = addHudTicker(() => {
    // (Gone as his feet are his own again, not a moment after)
    const now = hudLive.flipped > 0.06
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
.flip
  position: absolute
  inset: 0
  width: 100%
  height: 100%
  pointer-events: none
  opacity: 0
  // (Hidden, it is no layer at all)
  visibility: hidden
  transform: scale(1.14)
  transition: opacity 0.18s ease-in, transform 0.18s ease-in, visibility 0s 0.18s
  &.on
    opacity: 1
    visibility: visible
    transform: none
    transition: opacity 0.1s ease-out, transform 0.3s cubic-bezier(0.2, 1.4, 0.4, 1)
@media (prefers-reduced-motion: reduce)
  .flip, .flip.on
    transform: none
</style>
