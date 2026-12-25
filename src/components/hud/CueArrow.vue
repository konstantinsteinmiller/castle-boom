<template lang="pug">
  //- The lessons' hint arrow, tip down: a folded arrowhead, lit from the left,
  //- in flat gold on ink. Turn and place it by CSS.
  svg.cue-arrowhead(viewBox="0 0 40 44" aria-hidden="true")
    path.edge(:d="`${LEFT} ${RIGHT}`")
    path.lit(:d="LEFT")
    path.shade(:d="RIGHT")
    path.shine(d="M8.6 12.6 L18.6 34")
</template>

<script setup lang="ts">
/** Its two facets, folded along the middle. */
const LEFT = 'M20 40 L4 7 Q12 12.5 20 13 Z'
const RIGHT = 'M20 40 L36 7 Q28 12.5 20 13 Z'
</script>

<style scoped lang="sass">
.cue-arrowhead
  display: block
  overflow: visible
.edge
  fill: #141a33
  stroke: #141a33
  stroke-width: 7
  stroke-linejoin: round
.lit
  fill: #ffe07a
.shade
  fill: #ffae1f
.shine
  fill: none
  stroke: #fffbe6
  stroke-width: 2
  stroke-linecap: round
</style>
