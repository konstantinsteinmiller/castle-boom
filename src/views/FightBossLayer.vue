<template lang="pug">
  dialog.layer(ref="box" @close="$emit('close')" @click.self="box?.close()")
    div.inner
      header
        div
          h2 {{ name }}: its stats in this fight
          p.sub {{ when }} · level {{ row.level }} · {{ row.result }} after {{ clock(row.duration_s) }}{{ last ? ` · ${samples.length} samples, one every ${SAMPLE_S} s and at each turn of the fight` : '' }}
        button(type="button" autofocus @click="box?.close()") close

      div.cols
        section
          h3 The numbers
          table.sheet
            thead
              tr
                th(scope="col") Stat
                th(scope="col") As built now
                template(v-if="last")
                  th(scope="col") Fight's start
                  th(scope="col") Fight's end
                th(v-else scope="col") In this fight
            tbody
              tr(v-for="l in sheet" :key="l.name")
                th(scope="row") {{ l.name }}
                td {{ l.built }}
                template(v-if="last")
                  td {{ l.start }}
                  td(:class="{ changed: l.start !== l.end }") {{ l.end }}
                td(v-else) {{ l.start }}
        section.read
          h3 How to read it
          ul
            li As built now: today's tables at level {{ row.level }}, for a Flux with the plain buster of that level. A stronger Flux meets a boss with more health.
            li Pause, speed and distance follow the live skill score: ×1.00 at 50, quicker and closer above it.
            li Speed is its walk. Over skill 80, when it is too far away, it hurries on top of that: up to ×1.6, to 6 m/s at most.
            li The pause is before the boss's own dice (±20 %) and its shorter pauses below half health. The last real pause has both in it.
            li(v-if="!last") This fight was recorded before the boss was sampled: only its health is known. Every new fight has the whole course.

      section(v-if="last")
        h3 The course of the fight
        div.charts(@mouseleave="hover = -1")
          figure(v-for="c in charts" :key="c.name")
            figcaption
              span {{ c.name }}
              b {{ c.said }}
            svg(:viewBox="`0 0 ${W} ${H}`" role="img" :aria-label="`${c.name} over the fight`" @mousemove="point($event)")
              g(v-for="y in c.ticks" :key="y.v")
                line.grid(:x1="L" :x2="W - R" :y1="y.y" :y2="y.y")
                text.axis(:x="L - 6" :y="y.y + 4" text-anchor="end") {{ y.v }}
              text.axis(v-for="t in times" :key="t" :x="xOf(t)" :y="H - 4" text-anchor="middle") {{ clock(t) }}
              line.half(v-if="half !== null" :x1="xOf(half)" :x2="xOf(half)" :y1="T" :y2="H - B")
              line.cross(v-if="hover >= 0" :x1="xOf(samples[hover].t_s)" :x2="xOf(samples[hover].t_s)" :y1="T" :y2="H - B")
              polyline.line(:points="c.points.map(p => `${p.x},${p.y}`).join(' ')")
              circle.dot(v-for="p in c.points" :key="p.i" :cx="p.x" :cy="p.y" :r="hover === p.i ? 5 : 3.5")
        p.key(v-if="half !== null")
          i
          | below half health from here

      section(v-if="last")
        h3 Every sample
        div.scroll
          table
            thead
              tr
                th(v-for="c in COLS" :key="c[0]" scope="col") {{ c[0] }}
            tbody
              tr(v-for="(s, i) in samples" :key="i" :class="{ on: hover === i }" @mouseenter="hover = i" @mouseleave="hover = -1")
                td(v-for="c in COLS" :key="c[0]") {{ c[1](s) }}
</template>

<script setup lang="ts">
/** DEV-ONLY: the boss's own numbers during one recorded fight (`/fight-analysis`), beside what the tables say today. Plain strings: never in a build. */
import { computed, onMounted, ref } from 'vue'
import type { FightRow } from '@/game/dev/fightRow'
import { SAMPLE_S, type FightSample } from '@/game/dev/fightSample'
import { shotsToBeat, unitOf } from './unitSheet'

const props = defineProps<{ row: FightRow; samples: FightSample[]; name: string; when: string }>()
defineEmits<{ close: [] }>()
const box = ref<HTMLDialogElement | null>(null)
onMounted(() => box.value?.showModal())

const first = computed(() => props.samples[0])
const last = computed(() => props.samples[props.samples.length - 1])
const half = computed(() => props.samples.find(s => s.phase === 2)?.t_s ?? null)

type Num = number | ''
const clock = (s: number): string => { const t = Math.round(s); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` }
const num = (n: Num, unit = '', d = 2): string => (n === '' ? '–' : `${n.toLocaleString('en-US', { maximumFractionDigits: d })}${unit}`)
const pct = (n: Num): string => (n === '' ? '–' : `${Math.round(n * 100)} %`)
const mul = (n: Num): string => (n === '' ? '' : `×${n.toFixed(2)}`)
const both = (n: Num, unit: string, m: Num): string => (n === '' ? mul(m) || '–' : `${num(n, unit)}${m === '' ? '' : ` (${mul(m)})`}`)
const keeps = (s: FightSample): string => (s.keeps_from === '' ? mul(s.distance_mul) || '–' : `${num(s.keeps_from, '', 1)}–${num(s.keeps_to, ' m', 1)} (${mul(s.distance_mul)})`)
const knows = (s: FightSample): string => (s.learns === 'yes' ? 'ahead, and has learned your ways' : s.leads === 'yes' ? 'ahead of you' : 'where you stand')

// ─── The sheet ───────────────────────────────────────────────────────────────
const sheet = computed(() => {
  const u = unitOf(props.row.boss === 'twinMasters' ? 'echo' : props.row.boss)
  const lvl = props.row.level
  const line = (name: string, built: string, of: (s: FightSample) => string, old = '–'): { name: string; built: string; start: string; end: string } =>
    ({ name, built, start: first.value ? of(first.value) : old, end: last.value ? of(last.value) : '' })
  const twins = props.row.boss === 'twinMasters' ? 2 : 1
  return [
    line('Full health', u ? num(u.hp(lvl) * twins) : '–', s => num(s.boss_max_hp), num(props.row.boss_max_hp)),
    line('Health left', '', s => `${num(s.boss_hp)} (${pct(s.boss_hp / s.boss_max_hp)})`, `${pct(props.row.boss_hp_start)} to ${pct(props.row.boss_hp_end)}`),
    line('Damage of a hit', u ? num(u.dmg(lvl)) : '–', s => num(s.damage)),
    line('Damage it takes', u ? pct(u.def.armor) : '–', s => pct(s.takes)),
    line('Pause between attacks', u && props.row.boss !== 'grandMaster' ? `${num(u.def.cooldown)} s` : '–', s => both(s.pause_s, ' s', s.pause_mul)),
    line('Last real pause', '', s => num(s.last_pause_s, ' s')),
    line('Warning', u ? `${num(u.def.tele)} s` : '–', s => num(s.warning_s, ' s')),
    line('Walking speed', u && props.row.boss !== 'grandMaster' ? `${num(u.def.speed)} m/s` : '–', s => both(s.speed, ' m/s', s.speed_mul)),
    line('Keeps away', u && props.row.kind === 'boss' && props.row.boss !== 'grandMaster' ? `${u.def.range[0]}–${u.def.range[1]} m` : '–', keeps),
    line('Aims', '', knows),
    line('Your skill score', '', s => num(s.skill, '', 0)),
    ...(u ? [
      line('Perfect charges to beat it', `${shotsToBeat(u, lvl) * twins}`, () => ''),
      line('Weak to', u.weakTo || 'nothing', () => '')
    ].map(l => ({ ...l, start: '', end: '' })) : [])
  ]
})

// ─── The course, one measure a chart ─────────────────────────────────────────
const W = 400
const H = 150
const L = 38
const R = 10
const T = 10
const B = 22
const hover = ref(-1)
const span = computed(() => Math.max(1, last.value?.t_s ?? 1))
const xOf = (t: number): number => L + (W - L - R) * t / span.value
const nice = (rough: number): number => {
  const p = 10 ** Math.floor(Math.log10(rough))
  return [1, 2, 5, 10].map(k => k * p).find(k => k >= rough - 1e-9)!
}
const times = computed(() => {
  const by = [5, 10, 15, 30, 60, 120, 300, 600].find(k => span.value / k <= 5) ?? 1200
  return Array.from({ length: Math.floor(span.value / by) + 1 }, (_, i) => i * by)
})
const MEASURES: Array<{ name: string; of: (s: FightSample) => Num; say: (n: Num) => string; top?: number }> = [
  { name: 'Boss health', of: s => 100 * s.boss_hp / s.boss_max_hp, say: n => num(n, ' %', 0), top: 100 },
  { name: 'Your health', of: s => 100 * s.player_hp / s.player_max_hp, say: n => num(n, ' %', 0), top: 100 },
  { name: 'Your skill score', of: s => s.skill, say: n => num(n, '', 0), top: 100 },
  { name: 'Pause between attacks', of: s => s.pause_s, say: n => num(n, ' s') },
  { name: 'Walking speed', of: s => s.speed, say: n => num(n, ' m/s') },
  { name: 'Average distance to you', of: s => s.distance, say: n => num(n, ' m', 1) }
]
const charts = computed(() => MEASURES.map(m => {
  const all = props.samples.map((s, i) => ({ i, t: s.t_s, v: m.of(s) })).filter((p): p is { i: number; t: number; v: number } => p.v !== '')
  if (!all.length) return null
  const by = m.top ? 50 : nice(Math.max(...all.map(p => p.v), 0.01) * 1.1 / 3)
  const top = m.top ?? by * Math.ceil(Math.max(...all.map(p => p.v), 0.01) * 1.05 / by)
  const y = (v: number): number => T + (H - T - B) * (1 - v / top)
  const at = hover.value >= 0 ? props.samples[hover.value] : last.value
  return {
    name: m.name, said: at ? m.say(m.of(at)) : '', points: all.map(p => ({ i: p.i, x: xOf(p.t), y: y(p.v) })),
    ticks: Array.from({ length: Math.round(top / by) + 1 }, (_, i) => ({ v: Math.round(i * by * 100) / 100, y: y(i * by) }))
  }
}).filter(c => c !== null))
/** The sample nearest to the pointer, in all charts at once. */
const point = (ev: MouseEvent): void => {
  const b = (ev.currentTarget as SVGElement).getBoundingClientRect()
  const x = (ev.clientX - b.left) / b.width * W
  hover.value = props.samples.reduce((best, s, i) => (Math.abs(xOf(s.t_s) - x) < Math.abs(xOf(props.samples[best]!.t_s) - x) ? i : best), 0)
}

const AT: Record<FightSample['at'], string> = { start: ' start', beat: '', half: ' half', end: ' end' }
const COLS: Array<[string, (s: FightSample) => string]> = [
  ['Time', s => clock(s.t_s) + AT[s.at]],
  ['Health', s => `${num(s.boss_hp)} (${pct(s.boss_hp / s.boss_max_hp)})`],
  ['Doing', s => [s.state, s.attack].filter(Boolean).join(' · ') || '–'],
  ['Skill', s => num(s.skill, '', 0)],
  ['Pause (s)', s => both(s.pause_s, '', s.pause_mul)],
  ['Real (s)', s => num(s.last_pause_s)],
  ['Warning (s)', s => num(s.warning_s)],
  ['Speed (m/s)', s => both(s.speed, '', s.speed_mul)],
  ['Keeps away', keeps],
  ['Distance (m)', s => num(s.distance, '', 1)],
  ['Aims', s => (s.learns === 'yes' ? 'ahead, learns' : s.leads === 'yes' ? 'ahead' : 'at you')],
  ['Hit damage', s => num(s.damage)],
  ['Helpers', s => num(s.helpers)],
  ['Attacks', s => num(s.attacks)],
  ['Hits', s => num(s.hits_taken)],
  ['You dealt', s => num(s.damage_dealt)],
  ['You lost', s => num(s.damage_taken)]
]
</script>

<style lang="sass" scoped>
.layer
  width: min(1280px, calc(100vw - 32px))
  max-width: none
  max-height: calc(100vh - 32px)
  margin: auto
  padding: 0
  border: 1px solid #4a363c
  border-radius: 12px
  background: #1b1316
  color: #f3e9df
  font: 14px/1.45 system-ui, sans-serif
  user-select: text
  overflow: auto
  &::backdrop
    background: rgba(5, 3, 4, .75)
  :is(*)
    font-family: system-ui, sans-serif
.inner
  padding: 0 20px 20px
header
  position: sticky
  top: 0
  z-index: 1
  display: flex
  justify-content: space-between
  align-items: center
  gap: 20px
  padding: 16px 0 12px
  background: #1b1316
h2, h3, p, figure
  margin: 0
h2
  font-size: 20px
h3
  margin-bottom: 8px
  font-size: 15px
.sub, .axis, figcaption, thead th, .key
  color: #c9b6ac
button
  padding: 6px 14px
  font: inherit
  color: #f3e9df
  background: #38262b
  border: 0
  border-radius: 6px
  cursor: pointer
  &:focus-visible
    outline: 2px solid #ffb45a
section
  margin-top: 12px
  padding: 14px 16px
  background: #21181b
  border-radius: 10px
.cols
  display: grid
  grid-template-columns: minmax(0, 2fr) minmax(0, 1fr)
  gap: 12px
  section
    margin-top: 0
table
  width: 100%
  border-collapse: collapse
  font-variant-numeric: tabular-nums
th, td
  padding: 5px 10px
  text-align: right
  white-space: nowrap
  border-bottom: 1px solid #38282d
  &:first-child
    text-align: left
    padding-left: 4px
th
  font-weight: 600
.sheet th[scope=row]
  font-weight: 400
  color: #d9cbc0
.changed
  color: #ffc97a
.read ul
  margin: 0
  padding-left: 18px
  list-style: disc
  color: #d9cbc0
.read li
  margin-bottom: 6px
.charts
  display: grid
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr))
  gap: 16px 22px
figcaption
  display: flex
  justify-content: space-between
  b
    color: #f3e9df
    font-variant-numeric: tabular-nums
svg
  display: block
  width: 100%
.grid
  stroke: #3a2b30
.axis
  fill: #c9b6ac
  font-size: 12px
.half
  stroke: #ffb45a
  stroke-dasharray: 4 4
.cross
  stroke: #8b7780
.line
  fill: none
  stroke: #4f9be8
  stroke-width: 2
  stroke-linejoin: round
.dot
  fill: #4f9be8
  stroke: #21181b
  stroke-width: 2
.key
  display: flex
  align-items: center
  gap: 8px
  margin-top: 8px
  i
    width: 0
    height: 14px
    border-left: 2px dashed #ffb45a
.scroll
  overflow-x: auto
  th, td
    padding-inline: 4px
tbody tr.on
  background: #38282d
@media (max-width: 900px)
  .cols
    grid-template-columns: minmax(0, 1fr)
  .cols section
    overflow-x: auto
</style>
