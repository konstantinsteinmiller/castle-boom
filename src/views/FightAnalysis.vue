<template lang="pug">
  div.page
    header
      h1 Fight analysis
      nav
        a(href="#/boss-lab") boss lab
        a(href="#/levels") levels
        a(href="#/") game
      button(type="button" @click="load") reload
    p.err(v-if="error") {{ error }}
    p.empty(v-else-if="ready && !rows.length") No boss fight recorded yet. Play one on this server, then come back here: every fight is added to tests/boss-fights.csv.
    template(v-else-if="ready")
      div.filters
        label
          | Boss
          select(v-model="boss")
            option(value="") all bosses
            option(v-for="b in names" :key="b" :value="b") {{ title(b) }}
        label
          | Result
          select(v-model="result")
            option(value="") all
            option(value="won") won
            option(value="lost") lost
            option(value="left") left early
        label.check
          input(type="checkbox" v-model="cheats")
          | with cheats
        span.count {{ shown.length }} of {{ rows.length }} fights

      section.verdict(v-if="player")
        div.score
          span.big {{ player.score }}
          span.of of 100
          strong(:class="player.skilled ? 'yes' : 'no'") {{ player.skilled ? '✓' : '✗' }} {{ player.tier }}
        div.why
          h2 {{ player.skilled ? 'You play like a skilled player' : 'Not a skilled player yet' }}
          p
            | From the latest {{ player.fights }} {{ player.fights === 1 ? 'fight' : 'fights' }}{{ boss ? ` against ${title(boss)}` : '' }}. Skilled starts at {{ SKILLED_AT }}.
            template(v-if="!player.sure")  Too few fights for a sure answer: it takes {{ VERDICT_MIN }}.
          p Strongest: {{ player.best.name.toLowerCase() }}. Weakest: {{ player.worst.name.toLowerCase() }}. {{ TIPS[player.worst.id] }}
        div.parts
          div.part(v-for="p in player.parts" :key="p.id")
            span {{ p.name }}
            div.bar
              i(:style="{ width: `${100 * p.points / p.max}%` }")
            b {{ Math.round(p.points) }} / {{ p.max }}

      section.tiles(v-if="shown.length")
        div.tile(v-for="t in tiles" :key="t.name")
          span {{ t.name }}
          b {{ t.value }}
          small {{ t.note }}

      section(v-if="line.length > 1")
        h2 Skill score, fight by fight
        div.chart(@mouseleave="hover = -1")
          svg(:viewBox="`0 0 ${W} ${plotH}`" role="img" aria-label="Skill score of each fight, oldest first")
            g(v-for="y in [0, 20, 40, 60, 80, 100]" :key="y")
              line.grid(:x1="L" :x2="W - 8" :y1="yOf(y)" :y2="yOf(y)" :class="{ mark: y === SKILLED_AT }")
              text.axis(:x="L - 8" :y="yOf(y) + 4" text-anchor="end") {{ y }}
            text.axis(:x="W - 8" :y="yOf(SKILLED_AT) - 6" text-anchor="end") skilled from here
            polyline.line(:points="line.map(p => `${p.x},${p.y}`).join(' ')")
            circle.dot(v-for="(p, i) in line" :key="i" :cx="p.x" :cy="p.y" :r="hover === i ? 6 : 4" :class="{ lost: p.row.result !== 'won' }")
            rect.hit(v-for="(p, i) in line" :key="'hit' + i" :x="p.x - gap / 2" y="0" :width="gap" :height="plotH" @mouseenter="hover = i" @click="pick(p.row)")
          div.tip(v-if="line[hover]" :style="{ left: `${100 * line[hover].x / W}%`, top: `${100 * line[hover].y / plotH}%` }" :class="{ flip: line[hover].x > W * 0.7 }")
            b {{ line[hover].score }} · {{ title(line[hover].row.boss) }}
            span {{ when(line[hover].row) }}
            span {{ line[hover].row.result }} in {{ time(line[hover].row.duration_s) }}
        p.key
          i.full
          | won
          i.hollow
          | lost or left early

      section(v-if="bosses.length")
        h2 Boss by boss
        div.scroll
          table
            thead
              tr
                th(v-for="h in ['Boss', 'Fights', 'Won', 'Fastest win', 'Average win', 'Damage / s', 'Attacks avoided', 'Parries / fight', 'Perfect charges', 'Health lost / fight', 'Skill']" :key="h") {{ h }}
            tbody
              tr(v-for="b in bosses" :key="b.id" :class="{ on: boss === b.id }" @click="boss = boss === b.id ? '' : b.id")
                td {{ title(b.id) }}
                td {{ b.n }}
                td {{ b.won }}
                td {{ b.best ? time(b.best) : '–' }}
                td {{ b.avg ? time(b.avg) : '–' }}
                td {{ num(b.dps) }}
                td {{ pct(b.avoided) }}
                td {{ b.parries.toFixed(1) }}
                td {{ pct(b.perfect) }}
                td {{ pct(b.lost) }}
                td
                  b {{ b.score }}
                  |  {{ tierOf(b.score) }}

      section
        h2 Every fight
        div.scroll
          table
            thead
              tr
                th(v-for="c in COLS" :key="c.id" :class="{ text: c.id === 'boss' }" :aria-sort="sort === c.id ? (down ? 'descending' : 'ascending') : 'none'")
                  button.sort(type="button" @click="by(c.id)") {{ c.name }}{{ sort === c.id ? (down ? ' ▼' : ' ▲') : '' }}
                th Boss stats
            tbody
              template(v-for="r in sorted" :key="r.started_at + r.boss")
                tr(:class="{ on: open === r }" @click="open = open === r ? null : r")
                  td(v-for="c in COLS" :key="c.id" :class="[c.id === 'result' ? r.result : '', { text: c.id === 'boss' }]") {{ c.show(r) }}
                  td
                    button.small(type="button" :aria-label="`${title(r.boss)}: its stats in the fight of ${when(r)}`" @click.stop="layer = r") {{ sampled(r).length ? 'open' : 'open (base)' }}
                tr.more(v-if="open === r")
                  td(:colspan="COLS.length + 1")
                    div.detail
                      div.parts
                        div.part(v-for="p in view(r).parts" :key="p.id")
                          span {{ p.name }}
                          div.bar
                            i(:style="{ width: `${100 * p.points / p.max}%` }")
                          b {{ Math.round(p.points) }} / {{ p.max }}
                          small {{ p.fact }}
                        div.part(v-for="m in view(r).minus" :key="m.what")
                          span {{ m.what }}
                          b −{{ m.points }}
                      dl
                        template(v-for="[k, v] in details(r)" :key="k")
                          dt {{ k }}
                          dd {{ v }}

      FightBossLayer(v-if="layer" :key="layer.started_at + layer.boss" :row="layer" :samples="sampled(layer)" :name="title(layer.boss)" :when="when(layer)" @close="layer = null")

      section.notes
        h2 How it is counted
        ul
          li Dodged: an attack of the boss came out and never touched you. Blocks and parries count hits, so one attack can bring several.
          li Time runs only while you play: no menus, no freeze-frames, no time knocked out. It starts when the boss can first be hurt.
          li Damage per second is yours alone; what the Crimson deals is left out.
          li A fight stays the same one after a knock-out while the boss keeps its damage. A boss at full health again is a new fight.
          li Skill, 100 points: defence 35, staying healthy 20, charge timing 25, damage pace 20. Each knock-out costs 15 points (30 at most), each gel 5 (10 at most). A fight not won stays under {{ SKILLED_AT }}.
          li Damage pace compares you with perfect full charges of the gear you wore, so better gear alone does not raise the score.
          li Fights with a cheat (god mode, instant kill), left early or under 5 seconds do not count for the verdict.
</template>

<script setup lang="ts">
/**
 * DEV-ONLY (route `/fight-analysis`): how the owner plays the boss fights, from
 * `tests/boss-fights.csv` (written by `game/dev/fightLog.ts` through the dev
 * server's `tools/fights/plugin.mjs`). Plain strings: never in a build.
 */
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { FIGHTS_URL, SAMPLES_URL, sendFights } from '@/game/dev/fightFile'
import { samplesOf, type FightSample } from '@/game/dev/fightSample'
import FightBossLayer from './FightBossLayer.vue'
import {
  SKILLED_AT, VERDICT_MIN, attacksOf, counts, evaluate, judge, parseCsv, parseSamples, tierOf, type FightRow, type PartId, type Verdict
} from '@/game/dev/fightStats'

const rows = ref<FightRow[]>([])
const ready = ref(false)
const error = ref('')
const boss = ref('')
const result = ref('')
const cheats = ref(false)
const open = ref<FightRow | null>(null)
/** The fight whose boss stats are open, and every boss sample there is. */
const layer = shallowRef<FightRow | null>(null)
const samples = shallowRef<FightSample[]>([])
const sampled = (r: FightRow): FightSample[] => samplesOf(samples.value, r)

const load = async (): Promise<void> => {
  error.value = ''
  try {
    const waiting = await sendFights()
    const res = await fetch(FIGHTS_URL)
    if (!res.ok || res.headers.get('X-Fights') !== '1') throw new Error('This server does not know the fight file yet: restart it (pnpm dev).')
    const more = await fetch(SAMPLES_URL)
    samples.value = more.ok && more.headers.get('X-Fights') === '1' ? parseSamples(await more.text()) : []
    rows.value = parseCsv(await res.text()).map(r => Object.freeze(r))
    open.value = null
    if (waiting) error.value = `${waiting} fights still wait in this browser: the server did not take them.`
  } catch (e) { error.value = e instanceof Error ? e.message : String(e) }
  ready.value = true
}
const onFocus = (): void => { void load() }
onMounted(() => { void load(); addEventListener('focus', onFocus) })
onUnmounted(() => removeEventListener('focus', onFocus))

const NAMES: Record<string, string> = { vexMk1: 'Dr. Vex Mk1', grandMaster: 'Grand Master Bot', twinMasters: 'Twin Masters' }
const title = (id: string): string => NAMES[id] ?? id.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase())
const num = (n: number): string => (Math.round(n * 10) / 10).toLocaleString('en-US')
const pct = (n: number): string => `${Math.round(n * 100)} %`
const time = (s: number): string => { const t = Math.round(s); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` }
const when = (r: FightRow): string => r.started_at.slice(0, 19).replace('T', ' ')
const share = (a: number, b: number): number => (b > 0 ? a / b : 0)
const sum = (l: readonly FightRow[], f: (r: FightRow) => number): number => l.reduce((s, r) => s + f(r), 0)

const TIPS: Record<PartId, string> = {
  defence: 'Watch the wind-up: slide out of red marks, raise the shield late for the others.',
  health: 'Back off while the boss strikes and shoot in its pauses.',
  timing: 'Let the charge go right as the ring turns gold.',
  pace: 'Keep a charge building the whole time, while dodging too.'
}

const views = computed(() => new Map(rows.value.map(r => [r, evaluate(r)])))
const view = (r: FightRow): Verdict => views.value.get(r)!
const names = computed(() => [...new Set(rows.value.map(r => r.boss))].sort((a, b) => title(a).localeCompare(title(b))))
/** All filters but the boss: the boss table keeps its other rows. */
const some = computed(() => rows.value.filter(r => (!result.value || r.result === result.value) && (cheats.value || r.cheats !== 'yes')))
const shown = computed(() => some.value.filter(r => !boss.value || r.boss === boss.value))
/** The verdict: every result, or winning alone would make a player skilled. */
const player = computed(() => judge(rows.value.filter(r => !boss.value || r.boss === boss.value)))

const charged = (r: FightRow): number => r.perfect_shots + r.charged_shots
const tiles = computed(() => {
  const l = shown.value
  const won = l.filter(r => r.result === 'won')
  const secs = sum(l, r => r.duration_s)
  return [
    { name: 'Fights won', value: `${won.length} / ${l.length}`, note: `knocked out ${sum(l, r => r.downs)}×` },
    { name: 'Average win', value: won.length ? time(sum(won, r => r.duration_s) / won.length) : '–', note: won.length ? `fastest ${time(Math.min(...won.map(r => r.duration_s)))}` : 'no win yet' },
    { name: 'Damage per second', value: num(share(sum(l, r => r.damage_dealt), secs)), note: `${pct(share(sum(l, r => r.damage_dealt), sum(l, r => r.possible_dps * r.duration_s)))} of what is possible` },
    { name: 'Dodges per fight', value: num(sum(l, r => r.dodges) / l.length), note: `${pct(share(sum(l, r => r.dodges), sum(l, attacksOf)))} of all attacks` },
    { name: 'Blocks per fight', value: num(sum(l, r => r.blocks) / l.length), note: `${sum(l, r => r.blocks)} in all` },
    { name: 'Parries per fight', value: num(sum(l, r => r.parries) / l.length), note: `${sum(l, r => r.parries)} in all` },
    { name: 'Perfect charges', value: num(sum(l, r => r.perfect_shots) / l.length), note: `a fight, ${pct(share(sum(l, r => r.perfect_shots), sum(l, charged)))} of charged shots` }
  ]
})

const bosses = computed(() => names.value.map(id => {
  const l = some.value.filter(r => r.boss === id)
  const won = l.filter(r => r.result === 'won')
  return {
    id, n: l.length, won: won.length, best: won.length ? Math.min(...won.map(r => r.duration_s)) : 0, avg: won.length ? sum(won, r => r.duration_s) / won.length : 0,
    dps: share(sum(l, r => r.damage_dealt), sum(l, r => r.duration_s)),
    avoided: share(sum(l, r => r.dodges + r.attacks_parried), sum(l, attacksOf)), parries: share(sum(l, r => r.parries), l.length),
    perfect: share(sum(l, r => r.perfect_shots), sum(l, charged)), lost: share(sum(l, r => share(r.damage_taken, r.player_max_hp)), l.length),
    score: Math.round(share(sum(l, r => view(r).score), l.length))
  }
}).filter(b => b.n))

// ─── The line ────────────────────────────────────────────────────────────────
const W = 1000
const plotH = 240
const L = 40
const hover = ref(-1)
const yOf = (v: number): number => 12 + (plotH - 28) * (1 - v / 100)
const inTime = computed(() => shown.value.filter(counts).sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at)).slice(-60))
const gap = computed(() => (W - L - 40) / Math.max(1, inTime.value.length - 1))
const line = computed(() => inTime.value.map((row, i) => ({ row, score: view(row).score, x: L + 16 + i * gap.value, y: yOf(view(row).score) })))
const pick = (r: FightRow): void => { open.value = r }

// ─── All of them ─────────────────────────────────────────────────────────────
interface Col { id: string; name: string; of: (r: FightRow) => string | number; show: (r: FightRow) => string }
const col = (id: string, name: string, of: Col['of'], show: Col['show'] = r => String(of(r))): Col => ({ id, name, of, show })
const COLS: Col[] = [
  col('began', 'Began', r => Date.parse(r.started_at), when),
  col('boss', 'Boss', r => title(r.boss)),
  col('level', 'Level', r => r.level),
  col('result', 'Result', r => r.result, r => r.result + (r.cheats === 'yes' ? ' (cheat)' : '')),
  col('time', 'Time', r => r.duration_s, r => time(r.duration_s)),
  col('dodges', 'Dodges', r => r.dodges),
  col('blocks', 'Blocks', r => r.blocks),
  col('parries', 'Parries', r => r.parries),
  col('hits', 'Hits taken', r => r.hits_taken),
  col('dps', 'Damage / s', r => r.dps, r => num(r.dps)),
  col('perfect', 'Perfect charges', r => r.perfect_shots, r => `${r.perfect_shots} of ${charged(r)}`),
  col('downs', 'Knock-outs', r => r.downs),
  col('skill', 'Skill', r => view(r).score, r => `${view(r).score} ${view(r).tier}`)
]
const sort = ref('began')
const down = ref(true)
const by = (id: string): void => {
  if (sort.value === id) down.value = !down.value
  else { sort.value = id; down.value = id !== 'boss' && id !== 'result' }
}
const sorted = computed(() => {
  const c = COLS.find(o => o.id === sort.value)!
  const s = down.value ? -1 : 1
  return [...shown.value].sort((a, b) => { const x = c.of(a); const y = c.of(b); return x < y ? -s : x > y ? s : 0 })
})
const details = (r: FightRow): Array<[string, string]> => [
  ['Boss health', `${num(r.boss_max_hp)}, from ${pct(r.boss_hp_start)} to ${pct(r.boss_hp_end)}`],
  ['Damage dealt', num(r.damage_dealt)], ['Damage taken', `${num(r.damage_taken)} of ${num(r.player_max_hp)} health`],
  ['Shots', `${r.quick_shots} quick, ${charged(r)} charged, ${r.specials} special weapon`],
  ['Slides', String(r.slides)], ['Gels used', String(r.gels)], ['Flux', `level ${r.player_level}, ${r.device}`], ['Sector', r.sector], ['Game version', r.version]
]
</script>

<style lang="sass" scoped>
.page
  position: fixed
  inset: 0
  overflow-y: auto
  box-sizing: border-box
  padding: 20px max(20px, calc(50vw - 660px)) 60px
  background: #151012
  color: #f3e9df
  font: 14px/1.45 system-ui, sans-serif
  user-select: text
  :is(*)
    font-family: system-ui, sans-serif
header, .filters, nav
  display: flex
  align-items: center
  gap: 14px
h1
  margin: 0
  font-size: 24px
h2
  margin: 0 0 10px
  font-size: 16px
nav
  margin-right: auto
a
  color: #ffb45a
button, select
  padding: 6px 12px
  font: inherit
  color: #f3e9df
  background: #38262b
  border: 0
  border-radius: 6px
  cursor: pointer
button:focus-visible, select:focus-visible
  outline: 2px solid #ffb45a
.filters
  margin: 16px 0
  flex-wrap: wrap
  label
    display: flex
    align-items: center
    gap: 8px
.count
  margin-left: auto
  color: #c9b6ac
section
  margin-top: 16px
  padding: 16px 18px
  background: #21181b
  border-radius: 10px
.verdict
  display: grid
  grid-template-columns: auto minmax(220px, 1fr) minmax(280px, 1fr)
  gap: 28px
  align-items: center
  p
    margin: 0 0 6px
    color: #d9cbc0
.score
  display: grid
  justify-items: center
  .big
    font-size: 60px
    line-height: 1
    font-weight: 700
  .of
    color: #c9b6ac
  strong
    margin-top: 8px
    font-size: 17px
.yes, td.won
  color: #7fe0a0
.no, td.lost
  color: #ff9c8c
.parts
  display: grid
  gap: 8px
.part
  display: grid
  grid-template-columns: 110px 1fr 64px
  gap: 2px 10px
  align-items: center
  b
    text-align: right
    font-variant-numeric: tabular-nums
    grid-column: 3
  small
    grid-column: 2 / 4
    color: #c9b6ac
.bar
  height: 8px
  border-radius: 4px
  background: #3a2b30
  i
    display: block
    height: 100%
    border-radius: 4px
    background: #4f9be8
.tiles
  display: grid
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr))
  gap: 18px
.tile
  display: grid
  span, small
    color: #c9b6ac
  b
    font-size: 26px
    line-height: 1.25
.chart
  position: relative
  svg
    display: block
    width: 100%
.grid
  stroke: #3a2b30
  &.mark
    stroke: #8b7780
.axis
  fill: #c9b6ac
  font-size: 12px
.line
  fill: none
  stroke: #4f9be8
  stroke-width: 2
  stroke-linejoin: round
.dot
  fill: #4f9be8
  stroke: #21181b
  stroke-width: 2
  &.lost
    fill: #21181b
    stroke: #4f9be8
.hit
  fill: transparent
  cursor: pointer
.tip
  position: absolute
  display: grid
  padding: 8px 12px
  background: #0d090a
  border-radius: 6px
  white-space: nowrap
  pointer-events: none
  transform: translate(12px, -50%)
  &.flip
    transform: translate(calc(-100% - 12px), -50%)
.key
  display: flex
  align-items: center
  gap: 6px
  margin: 6px 0 0
  color: #c9b6ac
  i
    width: 8px
    height: 8px
    border-radius: 50%
    border: 2px solid #4f9be8
    &.full
      background: #4f9be8
    &.hollow
      margin-left: 12px
.scroll
  overflow-x: auto
table
  width: 100%
  border-collapse: collapse
  font-variant-numeric: tabular-nums
th, td
  padding: 7px 10px
  text-align: right
  white-space: nowrap
  border-bottom: 1px solid #38282d
  &:first-child
    text-align: left
    padding-left: 4px
th
  color: #c9b6ac
  font-weight: 600
.text
  text-align: left
tbody tr
  cursor: pointer
  &:hover
    background: #2b2024
  &.on
    background: #38282d
.more
  cursor: default
  td
    white-space: normal
.detail
  display: grid
  grid-template-columns: 1fr 1fr
  gap: 30px
  padding: 8px 4px
  text-align: left
dl
  display: grid
  grid-template-columns: 130px 1fr
  gap: 4px 12px
  margin: 0
  align-content: start
dt
  color: #c9b6ac
dd
  margin: 0
.sort
  padding: 0
  background: none
  color: inherit
  font-weight: 600
.small
  padding: 2px 10px
.notes
  color: #d9cbc0
  ul
    margin: 0
    padding-left: 18px
    list-style: disc
.err
  color: #ff9c8c
.empty
  margin-top: 40px
  font-size: 16px
@media (max-width: 900px)
  .verdict, .detail
    grid-template-columns: 1fr
</style>
