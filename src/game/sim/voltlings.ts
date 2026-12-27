import { CELL, type MapData, type Room } from '../world/levelGen'
import { floorAt, isSolidAt, type Nav } from '../world/nav'
import { roomAt } from './lessons'
import { createEnemy } from './enemies'
import { CHARGE_MUL, type PlayerStats } from './stats'
import type { Enemy } from './world'

/**
 * ─── The Volt Master's little clones (owner, 2026-12-27) ─────────────────────
 *
 * The moment his entrance is over three of them flash in round him, and three
 * more when he falls under `SECOND_AT` of his health. They keep their distance,
 * throw a small orb each now and then and teleport somewhere else
 * (`enemies.ts` 'voltling'). They fall apart when he does (`Mission.onKill`).
 */
export const VOLTLINGS = 3
export const SECOND_AT = 0.6
/** Their damage, a share of his. */
export const VOLTLING_DMG = 0.1

/** What a full charge of his takes off without a crit: a Voltling's whole health. */
export const fullShot = (s: Pick<PlayerStats, 'busterDmg' | 'chargeDmgMul'>): number =>
  Math.max(1, Math.round(s.busterDmg * s.chargeDmgMul * CHARGE_MUL[2]))

/** How many times three of them are due by now. */
export const wavesDue = (b: Enemy): number =>
  b.bossId !== 'voltMaster' || b.offstage || b.state === 'idle' || b.state === 'alert' || b.state === 'dead' ? 0 : b.hp < b.maxHp * SECOND_AT ? 2 : 1

/** Three of them round him, out of step with each other. */
export const makeVoltlings = (
  b: Enemy, o: { map: MapData; nav: Nav; room: Room | null; level: number; player: { x: number; z: number }; stats: Pick<PlayerStats, 'busterDmg' | 'chargeDmgMul'> }
): Enemy[] => {
  const { room } = o
  const a = Math.atan2(o.player.x - b.x, o.player.z - b.z)
  const fy = b.floor ?? floorAt(o.nav, b.x, b.z)
  return Array.from({ length: VOLTLINGS }, (_, k) => {
    let [x, z] = [b.x, b.z]
    // To his left, to his right and behind him: never between him and Flux
    const at = a + [-1.7, 1.7, Math.PI][k]!
    find: for (const r of [2.4, 1.9, 3.1, 1.5]) for (const turn of [0, 0.4, -0.4]) {
      const [tx, tz] = [b.x + Math.sin(at + turn) * r, b.z + Math.cos(at + turn) * r]
      if (isSolidAt(o.nav, tx, tz) || Math.abs(floorAt(o.nav, tx, tz) - fy) > 0.3 || (room && roomAt(o.map, tx, tz) !== room.id)) continue
      ;[x, z] = [tx, tz]
      break find
    }
    const e = createEnemy('voltling', o.level, x, z, b.room)
    e.hp = e.maxHp = fullShot(o.stats)
    e.dmg = Math.max(1, Math.round(b.dmg * VOLTLING_DMG))
    e.floor = fy
    if (room) e.leash = [room.x0 * CELL + 0.6, room.z0 * CELL + 0.6, (room.x0 + room.w) * CELL - 0.6, (room.z0 + room.h) * CELL - 0.6]
    e.yaw = a
    e.awake = true
    e.cd = 0.8 + k * 0.8
    e.state = 'act'
    e.attack = 'arrive'
    e.st = 0
    return e
  })
}
