<template lang="pug">
  //- One player's half of the keyboard: four keys to aim, one to fire.
  div.duel-keys(aria-hidden="true" dir="ltr")
    div.arrows(v-if="aim")
      KeyCap.up(:code="k.up" fixed)
      KeyCap(:code="k.left" fixed)
      KeyCap(:code="k.down" fixed)
      KeyCap(:code="k.right" fixed)
    KeyCap.go(v-if="fire" :code="k.fire[0]" fixed)
</template>

<script setup lang="ts">
import { computed } from 'vue'
import KeyCap from './KeyCap.vue'
import { DUEL_KEYS, type Side } from '@/game/duel/state'

const props = withDefaults(defineProps<{ side: Side; aim?: boolean; fire?: boolean }>(), { aim: true, fire: true })
const k = computed(() => DUEL_KEYS[props.side]!)
</script>

<style scoped lang="sass">
.duel-keys
  display: flex
  align-items: flex-end
  gap: 0.6em
.arrows
  display: grid
  grid-template-columns: repeat(3, auto)
  gap: 0.12em
  justify-items: center
  .up
    grid-column: 1 / -1
.go
  min-width: 2.6em
</style>
