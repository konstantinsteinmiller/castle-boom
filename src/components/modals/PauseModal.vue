<template lang="pug">
  FModal.pause-modal(:model-value="open" :title="t('pause.title')" @update:model-value="(v) => !v && resume()")
    div.pause
      div.c-title {{ t('pause.controls') }}
      ControlsPanel
    template(#footer)
      //- Giving up asks first, right here.
      div.actions(v-if="!confirming")
        FButton(type="primary" icon="play" :label="t('pause.resume')" @click="resume")
        FButton(type="secondary" icon="settings" :label="t('options.title')" @click="$emit('options')")
        FButton(type="danger" icon="flag" :label="t('pause.giveUp')" @click="confirming = true")
      div.confirm(v-else)
        p.ask {{ t('pause.giveUpAsk') }}
        div.actions
          FButton(type="primary" icon="play" :label="t('pause.resume')" @click="resume")
          FButton(type="danger" icon="flag" :label="t('pause.giveUp')" @click="giveUp")
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import FModal from '@/components/molecules/FModal.vue'
import FButton from '@/components/atoms/FButton.vue'
import ControlsPanel from '@/components/hud/ControlsPanel.vue'
import { flow } from '@/game/flow'
import { currentBattle } from '@/game/boot'

defineEmits<{ options: [] }>()
const { t } = useI18n()
const open = computed(() => flow.modal === 'pause')
/** Pressed once: the footer asks before the battle is lost. */
const confirming = ref(false)
watch(open, (o) => { if (o) confirming.value = false })
const resume = (): void => { flow.modal = '' }
const giveUp = (): void => {
  flow.modal = ''
  currentBattle()?.surrender()
}
</script>

<style scoped lang="sass">
@use '@/assets/css/kit' as *
.pause
  color: var(--ui-text)
  font-family: var(--font-ui)
.c-title
  font-size: max(var(--type-min), clamp(14px, 2.8vmin, 17px))
  font-weight: 700
  +cream
  color: var(--ui-gold-hi)
.confirm
  display: flex
  flex-direction: column
  align-items: center
  gap: 8px
.ask
  margin: 0
  color: var(--ui-text)
  font-family: var(--font-ui)
  font-size: max(var(--type-min), clamp(14px, 2.8vmin, 17px))
  text-align: center
.actions
  display: flex
  flex-wrap: wrap
  gap: 10px
  justify-content: center
</style>
