<template lang="pug">
  FModal(:model-value="cheatUi.open" :title="t('cheat.title')" @update:model-value="(v) => !v && (cheatUi.open = false)")
    div.cheats
      p.note {{ t('cheat.note') }}
      FButton(size="sm" type="secondary" :label="t('cheat.coins', { n: 5000 })" @click="addCoins(5000)")
      div.jump
        FButton(v-for="n in JUMPS" :key="n" size="sm" type="secondary" :label="t('battle.castle', { n })" @click="go(n)")
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import FModal from '@/components/molecules/FModal.vue'
import FButton from '@/components/atoms/FButton.vue'
import { cheatUi } from '@/use/useCheats'
import { startBattle } from '@/game/flow'
import { markCheated, profile, saveProfile } from '@/game/state/profile'

/** The cheat panel (ctrl+shift+alt+F1): coins, and any castle at once. A save
 *  that used it posts no score. */
const { t } = useI18n()
const JUMPS = [1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30]
const addCoins = (n: number): void => { markCheated(); profile.coins += n; saveProfile() }
const go = (n: number): void => {
  cheatUi.open = false
  markCheated()
  profile.castle = n
  saveProfile()
  void startBattle()
}
</script>

<style scoped lang="sass">
.cheats
  display: flex
  flex-direction: column
  align-items: center
  gap: 10px
.note
  margin: 0
  color: var(--ui-text)
  font-family: var(--font-ui)
  font-size: max(var(--type-min), 13px)
  text-align: center
.jump
  display: flex
  flex-wrap: wrap
  justify-content: center
  gap: 6px
</style>
