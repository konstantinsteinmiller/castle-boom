import { CELL, type WaterZone } from '../../world/levelGen'
import { groundAt, isSolidAt } from '../../world/nav'
import { PiranhaSchool } from '../../models/stageProps/piranha'
import { segNear } from '../secrets'
import type { ClimbBody, ClimbHost } from '../climb'
import type { Shot } from '../world'

/**
 * ─── Piranhas (the Tidewater Locks' water, `WaterZone.fish`) ─────────────────
 *
 * A school of small mechanical fish in a pool. They swim about until Flux is
 * near; once he is in their water, or rides over it, they circle him, and one
 * after the other breaks out of the ring, glows for TELL s, and darts at the
 * spot he was at: a step aside and it shoots past. Then it swims a loop and
 * takes its place in the ring again. Where he wades with his eyes over the
 * water, the way of the bite lies on it in the orange of what can be blocked. Over a gap (he rides the ferry) the dart
 * is a leap out of the water, over the deck and back in.
 *
 *  - In deep water they do the drowning (`sim/stages/water.ts` leaves off its
 *    own ticks while a school hunts him): one bite costs what one tick did,
 *    and a full school lands about as many. Fewer fish, fewer bites.
 *  - The shield stops them like any other attack; a parried one breaks.
 *  - Water swallows plasma: only a fish at the surface can be shot. Each comes
 *    up again and again on its round, fin out, and always for its bite if he
 *    stands out of the water; one shot of any kind does it. None comes back.
 *  - In the Tide Master's arena they come and go with the tide, bite for half
 *    as much, less often, and rarer still while his own flood stands
 *    (`ClimbHost.bossFlood`).
 */

/** What a bite costs (a share of full health): what a tick of drowning did. */
export const BITE_COST = 0.05
/** The school lets one go at him this often at most (s). */
export const BITE_GAP = 0.85
/** The arena's: half the bite, this much more time between two. */
export const CALM_BITE = 0.5
const CALM_GAP = 2.4
/** …and between two leaps at a ferry: about one lands in a crossing. */
const LEAP_GAP = 1.7
/** It glows before it darts for this long (s). */
export const TELL = 0.65
const DART_V = 8.5
const DART_T = 0.55
/** …from no further off than this (m). */
const DART_FROM = 4.2
const LEAP_T = 0.75
/** It swims on past him, then it has to go round again before its next (s). */
const PAST_T = 0.8
const REST = 1.0
/** Its mouth reaches this far (m). */
const REACH = 0.62
const SWIM_V = 2.6
const HUNT_V = 4.4
/** The ring round him (m), and how fast it turns (rad/s). */
const RING = 2.1
const TURN = 1.15
/** They notice him this far off (m), and are left alone beyond FAR. */
const NEAR = 9
const FAR = 34
/** It swims where there is at least this much water (m), this far off a wall. */
const SHOAL = 0.3
const GIRTH = 0.3
/** Its back out of the water: this far under the surface is still "at" it. */
const AT_SURFACE = 0.2
const HIT_R = 0.34
/** Riding over their water by less than this (m), he is in a leap's reach. */
const LEAP_UP = 2

type FishState = 'swim' | 'tell' | 'dart' | 'leap' | 'past'

export interface Fish {
  x: number
  y: number
  z: number
  yaw: number
  pitch: number
  state: FishState
  t: number
  rest: number
  /** Where it is heading, and until when. */
  tx: number
  tz: number
  tt: number
  /** Up at the surface now, and until when. */
  up: boolean
  upT: number
  dx: number
  dz: number
  sx: number
  sy: number
  sz: number
  bitten: boolean
  gone: boolean
  phase: number
}

export class Piranhas {
  readonly fish: Fish[] = []
  readonly school: PiranhaSchool
  /** They are after him this step: he is in (or over) their water. */
  hunting = false
  private gap = BITE_GAP
  private ring = 0
  private readonly calm: boolean
  /** The lowest the pool's bed lies (a gap's: far down). */
  private readonly bed: number

  constructor(private readonly host: ClimbHost, readonly def: WaterZone) {
    const n = def.fish!
    this.calm = !!def.tame
    let bed = Infinity
    for (let j = def.j0; j <= def.j1; j++) for (let i = def.i0; i <= def.i1; i++) bed = Math.min(bed, groundAt(host.map, (i + 0.5) * CELL, (j + 0.5) * CELL))
    this.bed = bed
    this.school = new PiranhaSchool(n)
    const cx = ((def.i0 + def.i1 + 1) / 2) * CELL
    const cz = ((def.j0 + def.j1 + 1) / 2) * CELL
    host.propParent(cx, cz).add(this.school.root)
    for (let i = 0; i < n; i++) {
      const f: Fish = {
        x: cx, y: def.hi - 0.4, z: cz, yaw: i * 2.4, pitch: 0, state: 'swim', t: 0, rest: i * 0.35, tx: cx, tz: cz, tt: 0, up: i % 2 === 0, upT: 1 + i * 0.7,
        dx: 0, dz: 1, sx: 0, sy: 0, sz: 0, bitten: false, gone: false, phase: i * 1.9
      }
      this.fish.push(f)
      this.scatter(f, def.hi)
    }
    this.pose(0)
  }

  get left(): number {
    let n = 0
    for (const f of this.fish) if (!f.gone) n++
    return n
  }

  /** Water enough to swim in at (x, z), clear of walls and islands. */
  wet(x: number, z: number, level: number): boolean {
    return this.deep(x, z, level) && this.deep(x - GIRTH, z, level) && this.deep(x + GIRTH, z, level) && this.deep(x, z - GIRTH, level) && this.deep(x, z + GIRTH, level)
  }

  private deep(x: number, z: number, level: number): boolean {
    const i = Math.floor(x / CELL)
    const j = Math.floor(z / CELL)
    const d = this.def
    if (i < d.i0 || i > d.i1 || j < d.j0 || j > d.j1) return false
    return groundAt(this.host.map, x, z) < level - SHOAL && !isSolidAt(this.host.nav, x, z)
  }

  /** The way from it to (x, z) is water all along. */
  private clear(f: Fish, x: number, z: number, level: number): boolean {
    const n = Math.max(1, Math.ceil(Math.hypot(x - f.x, z - f.z) / 0.6))
    for (let k = 1; k <= n; k++) if (!this.wet(f.x + (x - f.x) * k / n, f.z + (z - f.z) * k / n, level)) return false
    return true
  }

  /** Anywhere in the pool. */
  private scatter(f: Fish, level: number): void {
    const d = this.def
    for (let k = 0; k < 24; k++) {
      const x = (d.i0 + Math.random() * (d.i1 - d.i0 + 1)) * CELL
      const z = (d.j0 + Math.random() * (d.j1 - d.j0 + 1)) * CELL
      if (!this.wet(x, z, level)) continue
      f.x = f.tx = x
      f.z = f.tz = z
      return
    }
  }

  update(dt: number, time: number, level: number, p: ClimbBody, playing: boolean): void {
    this.hunting = false
    const d = this.def
    const off = Math.hypot(
      Math.max(d.i0 * CELL - p.x, 0, p.x - (d.i1 + 1) * CELL), Math.max(d.j0 * CELL - p.z, 0, p.z - (d.j1 + 1) * CELL))
    // A tide too low to swim in: gone down the drain till it is back
    const { root } = this.school
    const low = level < this.bed + SHOAL + 0.1
    root.visible = !low && this.left > 0
    if (low || off > FAR || !this.left) return
    const ground = groundAt(this.host.map, p.x, p.z)
    const inside = off === 0
    const wading = inside && ground < level - 0.2 && p.y < level - 0.2
    const over = inside && ground < level - SHOAL && p.y >= level - 0.2 && p.y - level < LEAP_UP
    const prey = playing && (wading || over)
    this.hunting = prey && wading
    this.ring += TURN * dt
    this.gap = Math.max(0, this.gap - dt)
    if (prey && this.gap <= 0) this.pick(p, level, over)
    let slot = 0
    for (const f of this.fish) {
      if (f.gone) continue
      this.step(f, slot++, dt, level, p, prey, over, off < NEAR)
    }
    this.pose(time)
  }

  /** The nearest rested one with a clear way goes for him. */
  private pick(p: ClimbBody, level: number, over: boolean): void {
    let best: Fish | null = null
    let bd = DART_FROM
    for (const f of this.fish) {
      if (f.gone || f.state !== 'swim' || f.rest > 0) continue
      const d = Math.hypot(f.x - p.x, f.z - p.z)
      if (d >= bd || d < 0.8 || !this.clear(f, p.x, p.z, level)) continue
      bd = d
      best = f
    }
    if (!best) return
    best.state = 'tell'
    best.t = 0
    const flood = this.calm && this.host.bossFlood?.() ? 2 : 1
    this.gap = (this.calm ? CALM_GAP : over ? LEAP_GAP : BITE_GAP) * flood
  }

  private step(f: Fish, slot: number, dt: number, level: number, p: ClimbBody, prey: boolean, over: boolean, near: boolean): void {
    const px = p.x - f.x
    const pz = p.z - f.z
    const pd = Math.hypot(px, pz) || 1
    f.t += dt
    f.rest = Math.max(0, f.rest - dt)
    f.upT -= dt
    if (f.upT <= 0) {
      f.up = !f.up
      f.upT = f.up ? 1.6 + Math.random() * 0.8 : 1.4 + Math.random() * 1.2
    }
    // Where he can be bitten: the chest, or what of him is under water
    const chest = Math.min(p.y + 1.05, level - 0.1)
    const out = p.y + 1.25 > level
    if (f.state === 'leap') {
      const u = Math.min(1, f.t / LEAP_T)
      // Over him and on into the water behind, or back where it came from
      const s = f.dx === 0 && f.dz === 0 ? 0 : u
      f.x = f.sx + f.dx * s
      f.z = f.sz + f.dz * s
      const top = Math.max(0.6, p.y + 1.15 - f.sy)
      f.y = f.sy + 4 * top * u * (1 - u)
      f.pitch = Math.cos(u * Math.PI) * 0.9
      if (!f.bitten && Math.hypot(p.x - f.x, p.z - f.z) < REACH && f.y > p.y - 0.2 && f.y < p.y + 1.8) this.bite(f)
      if (u >= 1) {
        this.splash(f.x, level, f.z)
        this.past(f)
      }
      return
    }
    let vx = 0
    let vz = 0
    let wantY = f.up ? level - 0.08 : Math.max(this.under(f, level), level - 1.1)
    if (f.state === 'tell') {
      if (!prey) { f.state = 'swim'; this.host.markers.cancelIf(o => o === f); return }
      wantY = over || out ? level - 0.08 : chest
      this.face(f, px, pz, dt * 12)
      const marks = this.host.markers
      if (out && !over) marks.aim(f, f.x, f.z, Math.atan2(px, pz), Math.min(1, f.t / TELL), { kind: 'block', long: DART_V * DART_T, half: REACH })
      // It draws back a little, shivering
      vx = -px / pd * 0.7
      vz = -pz / pd * 0.7
      if (f.t >= TELL) {
        f.t = 0
        f.bitten = false
        if (pd > DART_FROM + 1.5) { f.state = 'swim'; marks.cancelIf(o => o === f); return }
        f.sx = f.x
        f.sy = level - 0.1
        f.sz = f.z
        if (over) {
          f.state = 'leap'
          const far = 1 + 1.1 / pd
          f.dx = px * 2 * far
          f.dz = pz * 2 * far
          // (No water behind him: it only comes up to him, and drops back)
          if (!this.wet(f.x + f.dx, f.z + f.dz, level)) {
            const near = Math.max(0, 1 - 0.3 / pd)
            f.dx = px * near
            f.dz = pz * near
          }
          this.splash(f.x, level, f.z)
        } else {
          f.state = 'dart'
          f.dx = px / pd
          f.dz = pz / pd
        }
        f.yaw = Math.atan2(px, pz)
        this.host.sfx('dash', f.x, f.z)
        return
      }
    } else if (f.state === 'dart') {
      this.host.markers.keep(f)
      vx = f.dx * DART_V
      vz = f.dz * DART_V
      wantY = out ? level - 0.08 : chest
      if (!f.bitten && pd < REACH && f.y > p.y - 0.4 && f.y < p.y + 2) this.bite(f)
      if (f.t >= DART_T) this.past(f)
    } else if (f.state === 'past') {
      vx = f.dx * HUNT_V
      vz = f.dz * HUNT_V
      if (f.t >= PAST_T) { f.state = 'swim'; f.tt = 0 }
    } else {
      // Its place in the ring round him, or anywhere it likes
      f.tt -= dt
      const a = this.ring + slot * Math.PI * 2 / this.fish.length
      const r = RING + 0.35 * Math.sin(f.phase + f.t * 0.8)
      const rx = p.x + Math.sin(a) * r
      const rz = p.z + Math.cos(a) * r
      if (near && this.wet(rx, rz, level) && this.clear(f, rx, rz, level)) {
        f.tx = rx
        f.tz = rz
        f.tt = 0.4
      } else if (f.tt <= 0 || Math.hypot(f.tx - f.x, f.tz - f.z) < 0.4) this.roam(f, p, near, level)
      const dx = f.tx - f.x
      const dz = f.tz - f.z
      const d = Math.hypot(dx, dz)
      if (d > 0.05) {
        const v = Math.min(near ? HUNT_V : SWIM_V, d * 3 + 0.6)
        vx = dx / d * v
        vz = dz / d * v
      }
    }
    const nx = f.x + vx * dt
    const nz = f.z + vz * dt
    if (this.wet(nx, nz, level)) { f.x = nx; f.z = nz }
    else if (this.wet(nx, f.z, level)) f.x = nx
    else if (this.wet(f.x, nz, level)) f.z = nz
    else if (f.state !== 'tell') {
      // Against a wall: turn away. (A tide that fell from under it: find water)
      f.tt = 0
      if (f.state !== 'swim') { f.state = 'swim'; f.t = 0 }
      if (!this.wet(f.x, f.z, level)) this.scatter(f, level)
    }
    if (f.state !== 'tell' && Math.hypot(vx, vz) > 0.3) this.face(f, vx, vz, dt * (f.state === 'dart' ? 20 : 7))
    const y0 = f.y
    f.y += (Math.min(level - 0.06, wantY) - f.y) * Math.min(1, dt * 5)
    f.pitch += (Math.max(-0.6, Math.min(0.6, (f.y - y0) / Math.max(dt, 1e-4) * 0.25)) - f.pitch) * Math.min(1, dt * 6)
  }

  /** How deep it swims, down in the pool. */
  private under(f: Fish, level: number): number {
    const g = Math.max(level - 3, groundAt(this.host.map, f.x, f.z))
    return Math.min(level - 0.3, g + 0.22 + (level - g) * (0.25 + 0.2 * Math.sin(f.phase)))
  }

  /** Off to somewhere it can swim straight to: near him if he is about. */
  private roam(f: Fish, p: ClimbBody, near: boolean, level: number): void {
    let bd = Infinity
    f.tt = 1.4 + Math.random()
    for (let k = 0; k < 7; k++) {
      const a = Math.random() * Math.PI * 2
      const r = 1.2 + Math.random() * 4
      const x = f.x + Math.sin(a) * r
      const z = f.z + Math.cos(a) * r
      if (!this.clear(f, x, z, level)) continue
      const d = near ? Math.hypot(x - p.x, z - p.z) : Math.random()
      if (d >= bd) continue
      bd = d
      f.tx = x
      f.tz = z
    }
  }

  private past(f: Fish): void {
    f.state = 'past'
    f.t = 0
    const l = Math.hypot(f.dx, f.dz) || 1
    f.dx /= l
    f.dz /= l
    f.rest = PAST_T + REST + Math.random() * 0.6
  }

  private face(f: Fish, dx: number, dz: number, k: number): void {
    let d = Math.atan2(dx, dz) - f.yaw
    d = Math.atan2(Math.sin(d), Math.cos(d))
    f.yaw += d * Math.min(1, k)
  }

  private bite(f: Fish): void {
    const { host } = this
    const dmg = Math.max(1, Math.round(host.combat.maxHp * BITE_COST * (this.calm ? CALM_BITE : 1)))
    const l = Math.hypot(f.dx, f.dz) || 1
    const got = host.hitPlayer(null, dmg, { blockable: true, fromX: f.x - f.dx / l, fromZ: f.z - f.dz / l, kind: 'melee' })
    if (got === 'miss') return
    f.bitten = true
    host.sfx('bonk', f.x, f.z)
    if (got === 'parry') this.burst(f)
  }

  /** Flux's shot, on its way from (px, py, pz) to (x, y, z). */
  shot(s: Shot, level: number): boolean {
    if (!this.school.root.visible) return false
    for (const f of this.fish) {
      if (f.gone || f.y < level - AT_SURFACE) continue
      if (!segNear(s.px, s.py, s.pz, s.x, s.y, s.z, f.x, f.y + 0.05, f.z, HIT_R + s.radius)) continue
      this.burst(f)
      return true
    }
    return false
  }

  /** The one at the surface nearest the line of sight (vx, vy, vz) from
   *  (x, y, z), within `cone` (its cosine). Writes `out`; its cosine, or −1. */
  aim(x: number, y: number, z: number, vx: number, vy: number, vz: number, cone: number, level: number, out: { x: number; y: number; z: number }): number {
    let best = -1
    if (!this.school.root.visible) return best
    for (const f of this.fish) {
      if (f.gone || f.y < level - AT_SURFACE) continue
      const dx = f.x - x
      const dy = f.y + 0.05 - y
      const dz = f.z - z
      const d = Math.hypot(dx, dy, dz)
      if (d > 22) continue
      const c = (dx * vx + dy * vy + dz * vz) / (d || 1)
      if (c < cone || c <= best) continue
      best = c
      out.x = f.x
      out.y = f.y + 0.05
      out.z = f.z
    }
    return best
  }

  private burst(f: Fish): void {
    f.gone = true
    const { host } = this
    host.markers.cancelIf(o => o === f)
    host.fx.sparks(f.x, f.y + 0.1, f.z, '#ffb23a', 14, 5, 0.18)
    host.fx.sparks(f.x, f.y + 0.1, f.z, '#9fb2cc', 8, 4, 0.14)
    host.fx.riseRing(f.x, f.y + 0.06, f.z, '#e6fbff', 0.5, 12)
    host.sfx('explode', f.x, f.z)
    host.onPickup('bolt', 2)
  }

  private splash(x: number, level: number, z: number): void {
    const { fx } = this.host
    for (let k = 0; k < 7; k++) {
      const a = k / 7 * Math.PI * 2
      fx.emit({ x: x + Math.cos(a) * 0.15, y: level + 0.05, z: z + Math.sin(a) * 0.15, vx: Math.cos(a) * 1.3, vy: 2.4 + Math.random(), vz: Math.sin(a) * 1.3, color: '#e6fbff', size: 0.2, sizeEnd: 0.05, life: 0.5, gravity: 9 })
    }
  }

  private pose(time: number): void {
    this.fish.forEach((f, i) => {
      const hot = f.state === 'tell' ? Math.min(1, f.t / (TELL * 0.6)) : f.state === 'dart' || f.state === 'leap' ? 1 : 0
      const wag = Math.sin(time * (f.state === 'swim' ? 11 : 24) + f.phase) * (f.state === 'tell' ? 0.3 : 0.2)
      this.school.set(i, f.x, f.y, f.z, f.yaw + wag, f.pitch, hot, f.gone ? 0 : 1)
    })
    this.school.flush()
  }

  save(): number[] {
    return this.fish.map(f => (f.gone ? 1 : 0))
  }

  restore(s: unknown): void {
    if (!Array.isArray(s)) return
    this.fish.forEach((f, i) => { f.gone = s[i] === 1 })
  }
}
