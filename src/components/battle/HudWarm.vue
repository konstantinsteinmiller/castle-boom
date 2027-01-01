<template lang="pug">
  div.warm(aria-hidden="true")
    //- Every painted icon and part, fetched and decoded before a battle or a window asks for it.
    GameIcon.ico(v-for="n in ICONS" :key="n" :name="n")
    div.p(v-for="p in PARTS" :key="p" :class="p")
    div.sign 0
    StatBar(icon="castle" label="" :value="0.5" color="#b52a22" :n="1")
    PipRow(kind="balls" :left="1" :max="2" label="")
</template>

<script setup lang="ts">
import GameIcon from '@/components/icons/GameIcon.vue'
import { DRAGON_ICONS, DUEL_ICONS, GAME_ICON_NAMES } from '@/components/icons/iconNames'
import { dragon } from '@/game/data/dragon'
import { canDuel } from '@/game/duel/state'
import PipRow from './PipRow.vue'
import StatBar from './StatBar.vue'

/**
 * One of each plate and outlined letter, drawn (as good as invisible) while the
 * loader is up: the first picture of a kind costs the graphics chip up to half
 * a second on a first visit, and it is not to be spent in the opening flight;
 * and no plate pops in after its words.
 */
const ICONS = GAME_ICON_NAMES.filter(n => (dragon.on || !DRAGON_ICONS.includes(n)) && (canDuel() || !DUEL_ICONS.includes(n)))
const PARTS = ['b-gold', 'b-blue', 'b-green', 'b-navy', 'b-purple', 'b-red', 's-gold', 's-blue', 's-green', 's-navy', 's-red', 't-red', 't-blue', 'win', 'card', 'row', 'tip', 'panel', 'slot', 'key']
</script>

<style scoped lang="sass">
@use '@/assets/css/kit' as *
.warm
  position: absolute
  left: 0
  top: 0
  z-index: 9999
  opacity: 0.004
  pointer-events: none
.warm .ico
  position: absolute
  width: 32px
  height: 32px
.p
  position: absolute
  width: 120px
  height: 60px
  @each $n in 'gold', 'blue', 'green', 'navy', 'purple', 'red'
    &.b-#{$n}
      +plate($n, 40px)
  @each $n in 'gold', 'blue', 'green', 'navy', 'red'
    &.s-#{$n}
      +tag($n, 10px)
  &.t-red
    +title('red', 40px)
  &.t-blue
    +title('blue', 40px)
  &.win
    +part('window', 137)
  &.card
    +card
  &.row
    +row
  &.tip
    +tip
  &.panel
    +panel
  &.slot
    +square('slot')
  &.key
    +square('key', 50, 180)
.sign
  width: max-content
  font-family: var(--font-ui)
  font-weight: 700
  font-size: clamp(42px, 12vmin, 96px)
  rotate: -3deg
  +title('blue', 2em)
  +on-gold
</style>
