<script setup lang="ts">
/**
 * THE rewarded-ad mark: the painted film clapper. Every button that plays a
 * rewarded video carries this one, so "a video follows this click" reads the
 * same everywhere. Sized in em: it follows the label it sits beside.
 */
import GameIcon from '@/components/icons/GameIcon.vue'
</script>

<template lang="pug">
  GameIcon.reward-ad-badge(name="video")
</template>

<style scoped lang="sass">
.reward-ad-badge.game-icon
  width: 2em
  height: 2em
  margin-block: -0.2em
  filter: drop-shadow(0 1px 1px rgba(42, 26, 16, 0.6))
</style>
