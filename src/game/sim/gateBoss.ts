import { CELL, type MapData } from '../world/levelGen'
import { hud } from '../state/hud'
import { createMiniBoss, startMiniBoss } from './miniBosses'
import { SENTINEL_PROTOTYPE } from './miniBoss/sentinelPrototype'
import { MIRROR_SHADE } from './miniBoss/mirrorShade'
import type { MiniBossSpec } from './miniBoss/types'
import { ENEMIES, scaleHp } from '../data/enemies'
import type { Enemy } from './world'

/**
 * ─── A gate's mini-boss (#239, #251) ───────────────────────────────────────────────
 *
 * The Fortress's Gate hall is held by a Sentinel Prototype, with all its
 * attacks, its shield drones and its treads, but as hard to bring down as the
 * Gatekeeper that stood there before: the same health at every level
 * (`GATE_BASE_HP`, and `STAGE_GATEKEEPER_HP` on the story stage). It waits
 * offstage, crashes in once Flux stands in the hall, and its health bar shows
 * at the top. The hall's way out waits on it like on any guard
 * (`Mission.setupGuards`); nothing shuts behind him, and there is no prize.
 *
 * The room right behind the Beach is held the same way by Flux's own Shade
 * (`miniBoss/mirrorShade.ts`), with the health on its own sheet.
 */

/** The old Gatekeeper's health on its sheet. */
export const GATE_BASE_HP = ENEMIES.gatekeeper.hp
/** Flux is this far into the hall (m, from its edge) when it comes. */
const IN = 1.6
const BAR_FILL = 1.6
const BAR_LINGER = 1.6

export const createGateBoss = (level: number, x: number, z: number, room: MapData['rooms'][number], who?: 'mirrorShade'): Enemy => {
  const e = createMiniBoss((who ? MIRROR_SHADE : SENTINEL_PROTOTYPE) as MiniBossSpec, level, x, z, room)
  e.gate = true
  if (!who) e.hp = e.maxHp = scaleHp(GATE_BASE_HP, level)
  return e
}

export class GateBoss {
  private state: 'waiting' | 'fight' | 'won' = 'waiting'
  private t = 0

  constructor(
    private readonly h: {
      map: MapData
      readonly player: { x: number; z: number }
      sfx(name: 'challenge', x: number, z: number): void
      music(fight: boolean): void
      /** It steps up. */
      begun?(e: Enemy): void
    },
    readonly foe: Enemy
  ) {}

  private inside(): boolean {
    const r = this.h.map.rooms[this.foe.room]!
    const { x, z } = this.h.player
    return x > r.x0 * CELL + IN && z > r.z0 * CELL + IN && x < (r.x0 + r.w) * CELL - IN && z < (r.z0 + r.h) * CELL - IN
  }

  update(dt: number, playing: boolean): void {
    const e = this.foe
    this.t += dt
    if (this.state === 'waiting') {
      // Beaten before a resume: done.
      if (e.state === 'dead') { this.state = 'won'; this.t = 99; return }
      if (!playing || !this.inside()) return
      this.state = 'fight'
      this.t = 0
      startMiniBoss(e)
      hud.bossName = e.nameKey
      hud.bossStyle = 'challenge'
      hud.bossMarks = []
      hud.bossHp01 = 0
      hud.titleKey = e.nameKey
      hud.titleSub = ''
      hud.titleStyle = 'gate'
      hud.titleShownAt = performance.now()
      this.h.sfx('challenge', e.x, e.z)
      this.h.music(true)
      this.h.begun?.(e)
    } else if (this.state === 'fight') {
      hud.bossHp01 = e.state === 'dead' ? 0 : Math.min(this.t / BAR_FILL, e.hp / e.maxHp)
      if (e.state !== 'dead') return
      this.state = 'won'
      this.t = 0
    } else if (this.t > BAR_LINGER && this.t < 90) {
      // Once: another fight's bar is not its to clear.
      this.t = 99
      if (hud.bossName === e.nameKey) {
        hud.bossName = ''
        hud.bossStyle = ''
      }
      this.h.music(false)
    }
  }
}
