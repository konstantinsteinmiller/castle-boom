<template lang="pug">
  ResultsModal
  WorkshopModal(@options="emit('options')")
  PauseModal(@options="emit('options')")
  OptionsModal(:is-open="optionsOpen" @close="emit('closeOptions')")
</template>

<script setup lang="ts">
import ResultsModal from '@/components/modals/ResultsModal.vue'
import WorkshopModal from '@/components/modals/WorkshopModal.vue'
import PauseModal from '@/components/modals/PauseModal.vue'
import OptionsModal from '@/components/organisms/OptionsModal.vue'

defineProps<{ optionsOpen: boolean }>()
const emit = defineEmits<{ options: []; closeOptions: [] }>()
</script>
