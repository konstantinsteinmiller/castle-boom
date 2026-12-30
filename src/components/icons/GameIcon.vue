<script setup lang="ts">
import { iconArt } from './iconArt'
import type { GameIconName } from './iconNames'

/**
 * The one icon component: a painting (`iconArt.ts`). It fills its box, so the
 * CALLER owns the size: set a width and a height on it.
 */
defineProps<{ name: GameIconName }>()
</script>

<template lang="pug">
  img.game-icon(:src="iconArt(name)" alt="" aria-hidden="true" draggable="false")
</template>

<style scoped lang="sass">
.game-icon
  display: block
  flex: none
  width: 100%
  height: 100%
  max-width: none
  object-fit: contain
  // Decoration on top of a button: never let it swallow the press.
  pointer-events: none
  user-select: none
  -webkit-user-drag: none
</style>
