<template lang="pug">
  div.difficulty
    div.label {{ t('options.difficulty') }}
    div.seg(role="radiogroup" :aria-label="t('options.difficulty')")
      button.one(
        v-for="d in DIFFICULTIES"
        :key="d"
        type="button"
        role="radio"
        :aria-checked="d === userDifficulty"
        :class="{ on: d === userDifficulty }"
        @click="pick(d)"
      )
        GameIcon(:name="d")
        span {{ t(`options.difficulties.${d}`) }}
    p.hint(aria-live="polite") {{ hint }}
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import GameIcon from '@/components/icons/GameIcon.vue'
import { flow } from '@/game/flow'
import { sfx } from '@/game/audio/sfx'
import useUser from '@/use/useUser'
import { DIFFICULTIES, type Difficulties } from '@/utils/enums'

/** Easy, medium or hard: how many of the enemy fire at once. A castle that is being fought keeps the one it was built with. */
const { t } = useI18n()
const { userDifficulty, setSettingValue } = useUser()
const later = computed(() => flow.modal === 'pause')
const hint = computed(() => [t(`options.difficultyHints.${userDifficulty.value}`), later.value ? t('options.difficultyNext') : ''].join(' ').trim())
const pick = (d: Difficulties): void => {
  if (d === userDifficulty.value) return
  sfx('uiClick')
  setSettingValue('difficulty', d)
}
</script>

<style scoped lang="sass">
@use '@/assets/css/kit' as *
.difficulty
  width: 100%
  color: var(--ui-text)
  font-family: var(--font-ui)
.label
  margin-bottom: 3px
  padding-inline: 4px
  color: var(--ui-gold-hi)
  font-weight: 700
  font-size: max(var(--type-min), clamp(12px, 2.4vmin, 14px))
.seg
  display: grid
  grid-template-columns: repeat(3, minmax(0, 1fr))
  gap: 5px
.one
  display: flex
  flex-direction: column
  align-items: center
  justify-content: center
  gap: 1px
  min-height: max(var(--tap), 44px)
  padding: 5px 4px 6px
  font-family: var(--font-ui)
  font-weight: 700
  font-size: max(var(--type-min), clamp(12px, 2.5vmin, 15px))
  line-height: 1.1
  cursor: pointer
  +tag('navy', 0.6em)
  +cream
  .game-icon
    width: clamp(30px, 7vmin, 44px)
    height: clamp(30px, 7vmin, 44px)
  span
    max-width: 100%
    overflow-wrap: anywhere
  &.on
    +swap('sq-gold')
    +on-gold
  &:hover:not(.on)
    filter: brightness(1.15)
  &:active
    transform: translateY(2px)
.hint
  margin: 4px 0 0
  padding-inline: 4px
  font-size: max(var(--type-min), clamp(12px, 2.3vmin, 14px))
  line-height: 1.2
// A phone on its side: icon and word on one line.
@media (max-height: 460px)
  .one
    flex-direction: row
    gap: 4px
    min-height: 38px
    font-size: var(--type-min)
    .game-icon
      width: 24px
      height: 24px
</style>
