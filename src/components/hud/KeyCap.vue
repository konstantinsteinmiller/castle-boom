<template lang="pug">
  span.keycap(:class="{ wide: bound === 'Space', mouse: bound === 'MouseRight' || bound === 'MouseLeft' }" aria-hidden="true")
    //- The space bar is a bar, the mouse buttons a mouse: shapes, never words.
    span.bar(v-if="bound === 'Space'")
    svg.mouse-ico(v-else-if="bound === 'MouseRight' || bound === 'MouseLeft'" viewBox="0 0 20 28")
      rect(x="1.5" y="1.5" width="17" height="25" rx="8.5" class="m-body")
      path(:d="bound === 'MouseLeft' ? 'M10 1.5 A8.5 8.5 0 0 0 1.5 10 L1.5 12 L10 12 Z' : 'M10 1.5 A8.5 8.5 0 0 1 18.5 10 L18.5 12 L10 12 Z'" class="m-hot")
      line(x1="10" y1="1.5" x2="10" y2="12" class="m-seam")
      line(x1="1.5" y1="12" x2="18.5" y2="12" class="m-seam")
    template(v-else) {{ keyLabel(bound) }}
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { keyLabel } from '@/game/engine/keyLabels'
import { boundCode } from '@/game/engine/keyBindings'

/**
 * A small inline keycap — "[E] Open" on a desktop prompt, "1" on a weapon
 * button. Sized in `em`, so it follows the text it sits in. The letter comes
 * from the player's keyboard layout (`keyLabels.ts`). Decorative for screen
 * readers: the button it sits in carries the sentence.
 */
const props = defineProps<{ code: string; /** This very key, whatever the player has bound. */ fixed?: boolean }>()
/** The key as bound now: the prompt was written with the DEFAULT key
 *  (`keyBindings.ts`), the player may have moved the action. */
const bound = computed(() => props.fixed ? props.code : boundCode(props.code))
</script>

<style scoped lang="sass">
@use '@/assets/css/kit' as *
// An ivory keycap with a dark letter. Sized in `em`, so it scales with the text.
.keycap
  display: inline-grid
  place-items: center
  box-sizing: border-box
  min-width: 1.75em
  height: 1.75em
  padding: 0 0.42em 0.1em
  font-family: var(--font-ui)
  font-weight: 700
  font-size: 0.8em
  line-height: 1
  vertical-align: 0.12em
  flex: 0 0 auto
  +part('key', 50, $u: calc(1.75em / 180))
  color: var(--ui-ink)
  text-shadow: none
  &.wide
    min-width: 3.4em
  &.mouse
    min-width: 1.75em
    padding: 0.12em
.bar
  width: 1.9em
  height: 0.28em
  background: var(--ui-ink)
.mouse-ico
  width: 0.9em
  height: 1.2em
.m-body
  fill: none
  stroke: var(--ui-ink)
  stroke-width: 2.5
.m-hot
  fill: #d8881c
.m-seam
  stroke: var(--ui-ink)
  stroke-width: 2
</style>
