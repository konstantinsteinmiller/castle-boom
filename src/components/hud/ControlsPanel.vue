<template lang="pug">
  div.controls-panel
    div.row(v-for="r in rows" :key="r.id")
      div.glyphs
        //- (A small copy of the button itself.)
        span.trigger(v-if="r.id === 'fire' && device === 'touch'")
          GameIcon(name="cannon")
        InputGlyph(v-for="(g, i) in r.glyphs" :key="i" v-bind="g")
      span.name {{ t(`pause.label.${r.id}`) }}
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import GameIcon from '@/components/icons/GameIcon.vue'
import InputGlyph from './InputGlyph.vue'
import { device } from '@/game/battle/input'

/** Every control, as the lessons draw it, with its name. */
const { t } = useI18n()
type Glyph = InstanceType<typeof InputGlyph>['$props']
const rows = computed<{ id: 'aim' | 'fire' | 'guard'; glyphs: Glyph[] }[]>(() => device.value === 'touch'
  ? [
    { id: 'aim', glyphs: [{ kind: 'infinity', still: true }] },
    { id: 'fire', glyphs: [] },
    { id: 'guard', glyphs: [{ kind: 'finger', mode: 'tap' }] }
  ]
  : [
    { id: 'aim', glyphs: [{ kind: 'mouse', move: true, button: 'none', noKey: true }, { kind: 'wasd' }] },
    { id: 'fire', glyphs: [{ kind: 'mouse', click: true, noKey: true }, { kind: 'key', code: 'Space', wide: true }] },
    { id: 'guard', glyphs: [{ kind: 'mouse', click: true, noKey: true }, { kind: 'key', code: 'Space', wide: true }] }
  ])
</script>

<style scoped lang="sass">
@use '@/assets/css/kit' as *
.controls-panel
  display: grid
  grid-template-columns: repeat(3, 1fr)
  gap: 8px
  margin-top: 6px
.row
  display: flex
  flex-direction: column
  align-items: center
  justify-content: space-between
  gap: 6px
  padding: 12px 8px 10px
  +tip
  // (A tap's ring ends at the plate: past it, it gave the window a scrollbar.)
  overflow: clip
.glyphs
  display: flex
  align-items: center
  justify-content: center
  gap: 8px
  width: 100%
  height: clamp(44px, 11vmin, 72px)
  > *
    flex: 1 1 0
    min-width: 0
    max-width: 92px
    height: 100%
.trigger
  flex: 0 0 auto
  display: grid
  place-items: center
  aspect-ratio: 1
  +square('sq-red')
  .game-icon
    width: 66%
    height: 66%
.name
  color: var(--ui-text)
  font-weight: 700
  font-size: max(var(--type-min), clamp(12px, 2.6vmin, 15px))
  line-height: 1.15
  text-align: center
</style>
