<template lang="pug">
  svg.weapon-icon(xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" aria-hidden="true" focusable="false")
    path.ink(:d="ink")
    path(v-for="(s, i) in shapes" :key="i" :d="s.d" :fill="s.f")
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { WeaponId } from '@/game/data/weapons'
import { WEAPON_SHAPES } from './weaponIcons'

/** A special weapon's emblem (`weaponIcons.ts`), its ink line behind it. It
 *  fills its box: the caller sizes it. */
const props = defineProps<{ id: WeaponId | (string & {}) }>()
const shapes = computed(() => WEAPON_SHAPES[props.id as WeaponId] ?? [])
const ink = computed(() => shapes.value.filter(s => s.ink !== false).map(s => s.d).join(''))
</script>

<style scoped lang="sass">
.weapon-icon
  display: block
  width: 100%
  height: 100%
  overflow: visible
  pointer-events: none
.ink
  fill: #0c1230
  stroke: #0c1230
  stroke-width: 4.4px
  stroke-linejoin: round
</style>
