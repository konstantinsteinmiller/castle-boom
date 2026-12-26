import type { Object3D } from 'three'
import type { BossDef } from '../data/bosses'
import type { Particles } from '../fx/particles'
import { hud, pushHud } from '../state/hud'
import { hasLineOfSight, type Nav } from '../world/nav'
import type { PlayerStats } from './stats'
import type { Enemy, Shot } from './world'

/**
 * ─── #249: a Master caught at work can be shot ───────────────────────────────
 *
 * The Scrapper in the Shield hall, the Blaze Master at his press and the Frost
 * Master at his freezer take Flux's shots like the boss they are: the very
 * health and armour of the fight, the numbers, the bar on top of the screen.
 * They are gone in a few seconds, and the damage goes with them: the fight in
 * the arena starts at full health. A nice try.
 *
 * Unless Flux really brings one down (he came back far too strong): then that
 * was the fight. The mission puts the boss down for good on the spot
 * (`felled`), the arena stays empty, and the way to the weapon lesson and the
 * beam-out behind it is open.
 */

/** A Master on show, where a shot finds it now. */
export interface CameoBody {
  readonly boss: string
  /** Its feet (m). */
  readonly x: number
  readonly y: number
  readonly z: number
  /** It was struck: it lights up. */
  struck(): void
  /** It is down: whatever its show still held falls out, it leaves the scene.
   *  `apart` breaks its model into pieces first. */
  fall(apart: (model: Object3D) => void): void
}

export interface CameoDuelHost {
  readonly nav: Nav
  readonly fx: Particles
  readonly stats: Pick<PlayerStats, 'critChance' | 'critMul'>
  hitStop: number
  sfx(name: string, x?: number, z?: number): void
  shake(amount: number): void
  /** The Master on show now, and the boss of the arena he is. */
  cameo(): CameoBody | null
  arenaBoss(): Enemy | null
  /** He is down for good. */
  felled(body: CameoBody, boss: Enemy): void
}

/** The boss rule: the copied weapon it is weak to. */
const WEAK_MUL = 2.5

export class CameoDuel {
  /** What is left of it (full until the first hit). */
  hp = -1
  private bar = false

  constructor(private readonly h: CameoDuelHost) {}

  /** The Master Flux can hit now, with the boss he is: null when there is none. */
  private pair(): { c: CameoBody; b: Enemy } | null {
    const c = this.h.cameo()
    const b = c && this.h.arenaBoss()
    return c && b && b.state !== 'dead' && b.bossId === c.boss ? { c, b } : null
  }

  /** A player shot's step: true when it struck him (the shot ends there). */
  shot(s: Shot): boolean {
    const p = this.pair()
    if (!p) return false
    const { c, b } = p
    const cy = c.y + b.def.aimY
    // The nearest the step comes to his middle.
    const dx = s.x - s.px
    const dy = s.y - s.py
    const dz = s.z - s.pz
    const u = Math.max(0, Math.min(1, ((c.x - s.px) * dx + (cy - s.py) * dy + (c.z - s.pz) * dz) / (dx * dx + dy * dy + dz * dz || 1)))
    const x = s.px + dx * u
    const y = s.py + dy * u
    const z = s.pz + dz * u
    const r = b.def.hitR + s.radius
    if ((x - c.x) ** 2 + (y - cy) ** 2 + (z - c.z) ** 2 > r * r) return false
    // (Over the walls, on his way out, the sky is between them, not stone)
    if (!hasLineOfSight(this.h.nav, s.px, s.pz, x, z)) return false
    const heavy = s.kind === 'charge2' || s.kind === 'charge3' || s.kind === 'special'
    this.hit(p, s.dmg, { x, y, z, crit: s.crit, heavy, weapon: s.weapon, color: s.color })
    return true
  }

  /** A weapon that needs no shot (the Thunder Arc) at whoever is on show in
   *  front of (x, z, yaw), within `range`: where it struck, or null. */
  arc(x: number, z: number, yaw: number, range: number, dmg: number, weapon: string, color: string): { x: number; y: number; z: number } | null {
    const p = this.pair()
    if (!p) return null
    const { c, b } = p
    let a = Math.atan2(-(c.x - x), -(c.z - z)) - yaw
    while (a > Math.PI) a -= Math.PI * 2
    while (a < -Math.PI) a += Math.PI * 2
    if (Math.hypot(c.x - x, c.z - z) > range || Math.abs(a) > 0.7 || !hasLineOfSight(this.h.nav, x, z, c.x, c.z)) return null
    const at = { x: c.x, y: c.y + b.def.aimY, z: c.z }
    this.hit(p, dmg, { ...at, crit: false, heavy: true, weapon, color })
    return at
  }

  private hit({ c, b }: { c: CameoBody; b: Enemy }, amount: number, o: { x: number; y: number; z: number; crit: boolean; heavy: boolean; weapon: string; color: string }): void {
    const h = this.h
    if (this.hp < 0) this.hp = b.maxHp
    const weak = !!o.weapon && (b.def as BossDef).weakTo === o.weapon
    let crit = o.crit
    let dmg = amount * (weak ? WEAK_MUL : 1) * b.def.armor
    if (!crit && h.stats.critChance > 0 && Math.random() < h.stats.critChance) {
      crit = true
      dmg *= h.stats.critMul
    }
    dmg = Math.max(1, Math.round(dmg))
    this.hp = Math.max(0, this.hp - dmg)
    c.struck()
    if (weak) pushHud({ t: 'text', x: o.x, y: o.y + 0.6, z: o.z, key: 'combat.weak', color: '#ff9a2e' })
    pushHud({ t: 'damage', x: o.x, y: o.y + 0.2, z: o.z, amount: dmg, crit, weak, toPlayer: false })
    const col = crit ? '#ffd84a' : o.color
    h.fx.sparks(o.x, o.y, o.z, col, o.heavy ? 16 : 7, o.heavy ? 7 : 5, o.heavy ? 0.24 : 0.16)
    h.fx.flash(o.x, o.y, o.z, col, o.heavy ? 1.5 : 0.7, 0.1)
    h.sfx(crit ? 'crit' : o.heavy ? 'hitHeavy' : 'hit', c.x, c.z)
    if (o.heavy) {
      h.shake(0.18)
      h.hitStop = Math.max(h.hitStop, 0.05)
    }
    // His bar: how far there is to go.
    this.bar = true
    hud.bossName = b.nameKey
    hud.bossStyle = ''
    hud.bossHp01 = this.hp / b.maxHp
    if (this.hp <= 0) {
      this.hideBar()
      h.felled(c, b)
    }
  }

  /** Per step: gone over the wall, his bar goes, and what he lost with it. */
  step(): void {
    if (this.hp < 0 || this.h.cameo()) return
    this.hp = -1
    this.hideBar()
  }

  private hideBar(): void {
    if (!this.bar) return
    this.bar = false
    hud.bossName = ''
    hud.bossHp01 = 0
  }
}
