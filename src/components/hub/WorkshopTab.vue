<template lang="pug">
  div.workshop.sheet
    div.scroll
      div.section-title {{ t('workshop.tanks') }}
      div.tank-row
        div.tank-ico
          GameIcon(name="flask")
        div.tank-info
          div.tn {{ t('workshop.tankName') }}
          div.td {{ t('workshop.tankDesc') }}
          div.tc {{ t('workshop.owned', { n: profile.inv.tanks, max: stats.tanksMax }) }}
        button.buy(
          type="button"
          :disabled="profile.bolts < TANK_PRICE || profile.inv.tanks >= stats.tanksMax"
          @click="buyTank"
        )
          GameIcon.bi(name="nut")
          span {{ TANK_PRICE }}
      //- Out of bolts for the next upgrade of the best buster: a rewarded
      //- top-up worth two of its upgrades (Pip's catch-up points here).
      //- One video-for-bolts row at a time: the better of the two (`adOffer`).
      div.tank-row.drop(v-if="adOffer === 'upgrade'" data-lesson="bolts-ad")
        div.tank-ico.drop-ico
          GameIcon(name="anvil")
        div.tank-info
          div.tn {{ t('workshop.upgradeAdName') }}
          div.td {{ t('workshop.upgradeAdDesc') }}
        button.buy.offer(
          type="button"
          :disabled="adInFlight"
          :aria-label="t('workshop.dropAria', { n: upgradeAdAmount })"
          @click="claimUpgradeAd"
        )
          RewardAdBadge
          span +{{ upgradeAdAmount }}
          GameIcon.bi(name="nut")
      div.tank-row.drop(v-if="adOffer === 'drop'" data-lesson="bolts-ad")
        div.tank-ico.drop-ico
          GameIcon(name="gift")
        div.tank-info
          div.tn {{ t('workshop.dropName') }}
          div.td {{ t('workshop.dropDesc') }}
          div.tc(v-if="dropLeft > 0") {{ t('workshop.dropCooldown', { t: mmss(dropLeft) }) }}
        button.buy.offer(
          type="button"
          :disabled="dropLeft > 0 || adInFlight"
          :aria-label="t('workshop.dropAria', { n: dropAmount })"
          @click="claimDrop"
        )
          //- A film clapper for "+60" and the nut: signed, like every reward.
          RewardAdBadge
          span +{{ dropAmount }}
          GameIcon.bi(name="nut")
      div.section-title {{ t('workshop.upgrade') }}
      div.cols
        div.list
          button.row(
            v-for="it in items"
            :key="it.id"
            type="button"
            :class="{ sel: selId === it.id }"
            :style="{ '--rc': RARITY_COLOR[it.rarity] }"
            :data-lesson="it.id === profile.inv.equipped.chest ? 'armor' : undefined"
            @click="selId = it.id"
          )
            span.r-ico
              GameIcon(:name="SLOT_ICON[it.slot]")
            span.r-name {{ t(`item.${it.base}`) }}
              span.r-upg(v-if="it.upg") &nbsp;+{{ it.upg }}
            span.r-eq(v-if="isEquipped(it.id)") ●
        div.detail-col(v-if="selected")
          ItemDetail(:item="selected")
            //- One block: what the upgrade buys, and the button that buys it
            //- (the upgrade tour lights both).
            div.upg-block(data-lesson="upgrade")
              //- Which stats the button raises, by name and by how much: they
              //- light up as the upgrade lands.
              div.gains(v-if="gains.length")
                div.g-head
                  span {{ t('workshop.next') }}
                  span.g-lv +{{ selected.upg }}
                    GameIcon.g-to(name="right" aria-hidden="true")
                    b +{{ selected.upg + 1 }}
                div.gain(
                  v-for="g in gains"
                  :key="`${g.key}:${selected.id}:${selected.upg}`"
                  :class="{ landed: landed === selected.id }"
                  :data-stat="g.key"
                )
                  GameIcon.g-ico(:name="g.icon" aria-hidden="true")
                  span.g-name {{ g.name }}
                  span.g-vals
                    span.g-from {{ g.from }}
                    GameIcon.g-to(name="right" aria-hidden="true")
                    b.g-now {{ g.to }}
                  span.g-plus {{ g.gain }}
              button.btn.upgrade(
                type="button"
                :disabled="selected.upg >= MAX_UPG || profile.bolts < upgradeCost(selected)"
                @click="upgrade"
              )
                template(v-if="selected.upg >= MAX_UPG") {{ t('workshop.maxed') }}
                template(v-else)
                  | {{ t('workshop.upgradeBtn') }}
                  GameIcon.bi(name="nut")
                  | {{ upgradeCost(selected) }}
              //- Upgraded something not worn: put it on right here (a playtester
              //- looked for this button and had to go to the Hero tab).
              button.btn.equip(v-if="!isEquipped(selected.id)" type="button" @click="equip") {{ t('gear.equip') }}
              div.eq-tag(v-else) {{ t('gear.equipped') }}
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import RewardAdBadge from '@/components/atoms/RewardAdBadge.vue'
import GameIcon from '@/components/icons/GameIcon.vue'
import ItemDetail from './ItemDetail.vue'
import { formatGain, SLOT_ICON, STAT_ICON, statName } from './gearFormat'
import { profile, saveProfile, computeStats, isEquipped, upgradeItem, itemById, equipItem } from '@/game/state/profile'
import { currentHub } from '@/game/boot'
import { itemPower, upgradeCost, MAX_UPG } from '@/game/data/items'
import { upgradeLines } from '@/game/data/itemCompare'
import { RARITY_COLOR } from '@/game/models/palette'
import { sfx } from '@/game/audio/sfx'
import { usePipSupplies, mmss } from './pipSupplies'
import { workshopSel } from './hubLesson'

/** The Workshop: Repair Tanks, and upgrading gear with bolts (+1 … +10,
 *  +8 % main stat per level, a chip's own bonuses). Equipped gear is listed first. */
const { t, locale } = useI18n()
const TANK_PRICE = 150

// The rewarded bolts (the supply drop or the upgrade top-up): Pip's offer,
// shown here too, where the upgrade tour points at it (`pipSupplies.ts`).
const { dropAmount, dropLeft, upgradeAdAmount, adOffer, claimDrop, claimUpgradeAd, adInFlight } = usePipSupplies()
const stats = computed(() => { void profile.hero.skills; return computeStats() })
const items = computed(() => [...profile.inv.items]
  .sort((a, b) => Number(!!isEquipped(b.id)) - Number(!!isEquipped(a.id)) || itemPower(b) - itemPower(a)))
// Shared with the upgrade tour, which points at rows by what is selected.
// Opening the Workshop selects the buster, as it always has.
const selId = workshopSel
selId.value = profile.inv.equipped.buster
const selected = computed(() => itemById(selId.value))
/** What the button raises: each stat's name, now, after, and the gain. */
const gains = computed(() => (selected.value ? upgradeLines(selected.value) : []).map(l => ({
  key: l.key, icon: STAT_ICON[l.key] ?? 'chip', name: statName(t, l.key), ...formatGain(l.key, l.from, l.to, locale.value)
})))
/** The piece just upgraded: its stats light up (until another is picked). */
const landed = ref<string | null>(null)
watch(selId, () => { landed.value = null })
const equip = () => {
  if (!selected.value) return
  equipItem(selected.value.id)
  currentHub()?.refreshHero()
  sfx('weapon')
}
const buyTank = () => {
  if (profile.bolts < TANK_PRICE || profile.inv.tanks >= stats.value.tanksMax) { sfx('denied'); return }
  profile.bolts -= TANK_PRICE
  profile.inv.tanks++
  saveProfile()
  sfx('tank')
}
const upgrade = () => {
  const s = selected.value
  if (s && upgradeItem(s.id, upgradeCost(s), MAX_UPG)) {
    landed.value = s.id
    sfx('levelUp')
  } else sfx('denied')
}
</script>

<style scoped lang="sass">
@use './sheet'
@use '@/assets/css/tech' as *
.tank-row
  display: flex
  align-items: center
  gap: 10px
  padding: 12px
  background: rgba(7, 13, 28, 0.55)
  border-inline-start: var(--ui-rim-w) solid var(--ui-slate)
.tank-ico
  box-sizing: border-box
  width: 46px
  aspect-ratio: 8 / 7
  height: auto
  padding: 9px 11px
  color: var(--ui-ok-hi)
  +tech-hex(var(--ui-ok), linear-gradient(180deg, #14553c, #0a2530), var(--ui-edge))
.drop
  margin-top: 8px
.drop-ico
  color: var(--ui-gold-hi)
  +tech-hex(var(--ui-gold), linear-gradient(180deg, #5a4308, #2a1d04), var(--ui-edge))
.tank-info
  flex: 1
.tn
  font-size: max(var(--type-min), clamp(14px, 3vmin, 17px))
.td
  font-size: max(var(--type-min), clamp(11px, 2.4vmin, 13px))
  color: var(--ui-dim)
.tc
  font-size: max(var(--type-min), clamp(11px, 2.4vmin, 13px))
  color: var(--ui-cyan-hi)
.buy
  display: flex
  align-items: center
  gap: 4px
  min-height: max(2.5rem, var(--tap))
  padding: 8px 16px
  color: var(--ui-gold-hi)
  font-family: var(--font-ui)
  font-weight: 700
  font-size: max(var(--type-min), 12px)
  text-transform: uppercase
  letter-spacing: 0.05em
  +tech-plate(var(--ui-gold), tech-fill(var(--ui-gold), 26%), 0.5rem, var(--ui-edge), false)
  &:disabled
    filter: grayscale(0.8) brightness(0.7)
  &.offer
    --plate-edge: var(--ui-cyan)
    --plate-fill: #{tech-fill(var(--ui-cyan), 26%)}
    color: var(--ui-cyan-hi)
.bi
  display: inline-block
  width: 16px
  height: 16px
  vertical-align: -3px
.cols
  display: flex
  gap: 10px
.list
  flex: 1
  min-width: 0
  display: flex
  flex-direction: column
  gap: 4px
  max-height: 40vh
  overflow-y: auto
.row
  display: flex
  align-items: center
  gap: 8px
  min-height: calc(var(--tap) - 4px)
  flex: none
  padding: 6px 10px
  border-inline-start: var(--ui-rim-w) solid var(--rc)
  background: rgba(7, 13, 28, 0.55)
  color: var(--ui-text)
  text-align: left
  font-family: var(--font-ui)
  font-size: max(var(--type-min), clamp(12px, 2.6vmin, 14px))
  &.sel
    background: linear-gradient(90deg, color-mix(in srgb, var(--rc) 28%, transparent), rgba(7, 13, 28, 0.55))
.r-ico
  width: 18px
  height: 18px
  color: var(--rc)
.r-name
  flex: 1
  color: var(--rc)
  white-space: nowrap
  overflow: hidden
  text-overflow: ellipsis
.r-upg
  color: var(--ui-gold)
.r-eq
  color: var(--ui-ok)
.detail-col
  flex: 1
  min-width: 0
.upg-block
  display: flex
  flex-direction: column
  gap: 8px
// The stats the button raises: a green plate right on top of it.
.gains
  display: flex
  flex-direction: column
  gap: 6px
  padding: 8px 10px
  font-family: var(--font-ui)
  +tech-plate(var(--ui-ok), linear-gradient(180deg, #0f3d31, #0a2028), 0.5rem, var(--ui-edge), false)
.g-head
  display: flex
  justify-content: space-between
  align-items: center
  gap: 8px
  font-size: max(var(--type-min), clamp(11px, 2.3vmin, 13px))
  color: var(--ui-dim)
  b
    color: var(--ui-gold-hi)
.g-lv
  display: inline-flex
  align-items: center
  gap: 4px
.gain
  display: flex
  flex-wrap: wrap
  align-items: center
  gap: 4px 8px
  font-size: max(var(--type-min), clamp(13px, 2.9vmin, 17px))
  font-weight: 700
  color: var(--ui-text)
.g-ico
  flex: none
  width: 1.4em
  height: 1.4em
  color: var(--ui-ok-hi)
.g-name
  flex: 1 1 5em
  // (A chip's stats come out of a sentence: "critical chance")
  &::first-letter
    text-transform: uppercase
  min-width: 0
  overflow-wrap: anywhere
.g-vals
  display: inline-flex
  align-items: center
  gap: 5px
  white-space: nowrap
.g-from
  color: var(--ui-dim)
.g-to
  flex: none
  width: 0.8em
  height: 0.8em
  color: var(--ui-ok-hi)
.g-now
  font-size: 1.2em
  color: #ffffff
.g-plus
  flex: none
  padding: 1px 8px
  color: #06231a
  font-weight: 800
  white-space: nowrap
  +tech-plate(#8dffc4, linear-gradient(180deg, #8dffc4, #3fdc92), 0.3rem, 1px, false)
.landed
  animation: gain-row 0.7s ease-out
  .g-from
    display: inline-block
    animation: gain-pop 0.7s cubic-bezier(0.2, 1.8, 0.4, 1)
@keyframes gain-row
  0%, 30%
    background: rgba(141, 255, 196, 0.45)
  100%
    background: transparent
@keyframes gain-pop
  0%, 45%
    color: #ffffff
    transform: scale(1.6)
@media (prefers-reduced-motion: reduce)
  .landed .g-from
    animation: none
.btn
  min-height: max(2.5rem, var(--tap))
  padding: 9px 14px
  font-family: var(--font-ui)
  font-weight: 700
  text-transform: uppercase
  letter-spacing: 0.05em
  font-size: max(var(--type-min), clamp(13px, 2.8vmin, 16px))
  +tech-plate(var(--ui-gold), tech-fill(var(--ui-gold), 26%), 0.55rem)
  &:disabled
    filter: grayscale(0.8) brightness(0.7)
.upgrade
  color: var(--ui-gold-hi)
  .bi
    margin-inline: 0.4em 0.15em
// The Hero tab's equip button, under the upgrade.
.equip
  --plate-edge: var(--ui-cyan)
  --plate-fill: #{tech-fill(var(--ui-cyan), 26%)}
  color: var(--ui-cyan-hi)
.eq-tag
  text-align: center
  font-family: var(--font-ui)
  font-size: max(var(--type-min), clamp(12px, 2.6vmin, 14px))
  color: var(--ui-ok)
@media (orientation: portrait)
  .cols
    flex-direction: column
</style>
