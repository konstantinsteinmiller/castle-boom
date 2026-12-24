<template lang="pug">
  //- A challenge mini-boss's portrait, baked from its sculpt
  //- (`scripts/render-portraits.mjs --hd`), in an amber hexagon. One without
  //- a sculpt keeps what the slot shows (the trophy).
  span.mini-face(v-if="src" aria-hidden="true")
    img(:src="src" alt="" draggable="false")
  slot(v-else)
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { FIGURE_FACES } from '@/game/models/hdFiles'

/** `name`: its i18n key (`miniboss.<id>`), what the bar and the card know it by. */
const props = defineProps<{ name: string }>()
const src = computed(() => FIGURE_FACES[props.name.replace(/^miniboss\./, '')])
</script>

<style scoped lang="sass">
@use '@/assets/css/tech' as *
.mini-face
  position: relative
  display: inline-grid
  place-items: center
  flex: none
  width: var(--face, 2em)
  height: var(--face, 2em)
  isolation: isolate
  &::before
    content: ''
    position: absolute
    inset: 0
    z-index: -1
    +tech-hex(#ffb43a, radial-gradient(circle at 50% 35%, #8a4a1c, #0d1124 75%), var(--ui-edge))
  img
    width: 86%
    height: 86%
    object-fit: cover
    pointer-events: none
    +tech-hex-cut
</style>
