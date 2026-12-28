<template lang="pug">
  div.mini-game(ref="el" aria-hidden="true")
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'

/**
 * The loading mini-game's place (#Mini1, #262) in the in-app loaders. The game
 * itself (`utils/loaderGame`) is the inline script index.html's splash runs
 * before the bundle; this only hands it a place: still playing on the splash,
 * it moves over as it stands; stopped, it goes on at the machine it had got to.
 * Pure decoration: it never gates or delays the loading, and is gone with the
 * screen. A weak device has no game: `no-play` on <html> folds the place away.
 */
const el = ref<HTMLElement | null>(null)
let stop: (() => void) | null = null

onMounted(() => {
  if (el.value) stop = window.__loaderGame?.mount(el.value) ?? null
})
onUnmounted(() => { stop?.(); stop = null })
</script>

<style scoped lang="sass">
// The same box as index.html's .s-mini (tests/ui/splashLogo.test.ts): twice as
// wide as high (`WIDE` in utils/loaderGame/stage.ts), in the middle.
.mini-game
  --mini: clamp(65px, min(42vw, 25.5vh), 204px)
  position: absolute
  top: 100%
  left: calc(50% - var(--mini))
  width: calc(2 * var(--mini))
  height: var(--mini)
  margin-top: clamp(2px, 0.6vmin, 6px)
  touch-action: none
  cursor: crosshair

// Short screens (landscape phones): in the column's flow, smaller, rather
// than hidden; the loader shrinks its logo to match. Gone only with no room.
@media (max-height: 600px)
  .mini-game
    position: relative
    left: auto
    margin: 0
@media (max-height: 240px)
  .mini-game
    display: none
.no-play .mini-game
  display: none
</style>
