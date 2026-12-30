<template lang="pug">
  div.splash-backdrop(aria-hidden="true")
    img.backdrop-scene(src="/images/ui/siege.webp" alt="" decoding="async" draggable="false")
</template>

<script setup lang="ts">
/** The boot loader's backdrop (FLogoProgress.vue: the painted siege over its evening sky), for every other loading screen. */
</script>

<style scoped lang="sass">
// Same values as FLogoProgress.vue's .splash-backdrop / .backdrop-scene.
.splash-backdrop
  position: absolute
  inset: 0
  overflow: hidden
  pointer-events: none
  background: radial-gradient(circle at 50% 40%, #35537d 0%, #1a2b44 52%, #0c1523 100%)

.backdrop-scene
  position: absolute
  inset: 0
  width: 100%
  height: 100%
  object-fit: cover
  object-position: 50% 60%
  pointer-events: none
</style>
