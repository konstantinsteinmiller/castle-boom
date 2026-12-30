import type { Object3D } from 'three'
import { buildGantryCrane, HOOK_DROP, type CraneFeeder, type GantryCrane } from '../models/gantryCrane'
import { deviceTier } from '../engine/sceneTier'
import { buildCrate } from '../models/props'
import type { CraneSpot } from '../world/decor'
import type { Theme } from '../world/themes'
import type { Particles } from '../fx/particles'

/**
 * ─── A room's crane at work (#114) ───────────────────────────────────────────
 *
 * The crane over a room (`world/decor.ts` plans where): it idles about, the
 * bridge rolling to a new spot every so often, the hook on its cable swaying
 * a little; a Scrapyard crane holds a crate, the Polarity Works' a casting.
 * Over the tutorial's crate lesson it DELIVERS: rolls over the spot, lowers
 * nothing, lets go — the crate falls, lands with a thud and a dust ring, and
 * is the lesson's crate (it stood there all along for the lesson's logic).
 * Over the golem room it holds the sleeping golem until Flux walks in, then
 * drops it (`Mission`'s golem drop). Looks only: it never touches a body —
 * except its idle crate, which a charged shot breaks (#134: nearly every
 * playtester shot at it): its loot rains down, and the hook stays empty.
 */

export interface RoomCraneHost {
  propParent(x: number, z: number): Object3D
  sfx(name: string, x?: number, z?: number): void
  fx: Particles
  shake(a: number): void
  player: { x: number; z: number }
}

/** Rolling to a spot (s), and the fall's pull (m/s²). */
const TRAVEL = 1.3
/** A shown delivery (`dropLoad`'s `show`): slow enough to be followed by eye,
 *  an amber blink and a clack off the trolley every SHOW_BEAT s. */
export const SHOW_TRAVEL = 2.4
const SHOW_BEAT = 0.4
export const CRANE_G = 22
/** The idle wander: a new spot every IDLE_EVERY..+IDLE_JITTER s. */
const IDLE_EVERY = 7
const IDLE_JITTER = 5
/** A crate's height (props.ts: buildCrate's 1.15 m box). */
const CRATE_H = 1.15
/** The hanging crate's reach for a shot, round its middle (m). */
const LOAD_R = 0.62
/** A crane that refills (the tutorial's): a new crate on the hook this long
 *  after the last one left it — shot down, dropped or delivered (s). */
export const CRANE_REFILL = 14

/** A drum crane's trucks stop this far short of its rails' ends (m). */
const DRUM_STOP = 0.95
/** Its feeder's curtain, this far beyond the hook at that stop; the crate
 *  waits as far behind it (m). */
const FEED_GAP = 0.72
const FEED_IN = 1.5
/** The way back to the feeder, and the crate's out of it (s). */
export const FEED_ROLL = 2.2
export const FEED_SLIDE = 1.3

interface Delivery {
  obj: Object3D
  x: number
  z: number
  groundY: number
  height: number
  onLand?: () => void
  /** How long the way there takes (s), and whether it says so (`dropLoad`). */
  travel: number
  show: boolean
  t: number
  from: { u: number; v: number }
  to: { u: number; v: number }
  falling: boolean
  y: number
  vy: number
}

export class RoomCrane {
  readonly crane: GantryCrane
  private readonly cx: number
  private readonly cz: number
  private readonly alongX: boolean
  private readonly idleLoad: Object3D | null
  /** The idle crate was shot down: the hook stays empty. */
  loadBroken = false
  /** A new crate comes onto the hook CRANE_REFILL s after the last one left.
   *  Off on every crane since 2026-12-15 (a crate popping onto an empty hook
   *  read as bad design); kept for a level that shows where crates come from. */
  refills = false
  private refillT = -1
  private job: Delivery | null = null
  /** Over a spot, held there (the golem): no wandering. */
  private parked = false
  /** Fetching a crate at the feeder (`feed`): the time in it. */
  private feedT = -1
  private readonly feedFrom = { u: 0, v: 0 }
  /** No more wandering (`rest`): somebody is about to leap past it. */
  private stopped = false
  private wanderT = 2
  private wander = { from: { u: 0, v: 0 }, to: { u: 0, v: 0 }, t: 1 }
  private readonly tipY: number
  /** The cable out while it idles (m). */
  private readonly rest: number

  constructor(private readonly host: RoomCraneHost, readonly spot: CraneSpot, private readonly theme: Theme) {
    this.alongX = spot.alongX
    this.cx = (spot.x0 + spot.x1) / 2
    this.cz = (spot.z0 + spot.z1) / 2
    const len = spot.alongX ? spot.x1 - spot.x0 : spot.z1 - spot.z0
    const span = spot.alongX ? spot.z1 - spot.z0 : spot.x1 - spot.x0
    // The girders run along the walls' tops: on the wall slab's middle (the
    // room's edge, 0.1 out), over the corners (#216).
    this.crane = buildGantryCrane(len + 0.4, span + 0.2, spot.carry === 'claw' ? 'claw' : 'none', spot.posts, deviceTier() !== 'strong', spot.below, this.feeder(len))
    this.rest = HOOK_DROP + (spot.cable ?? 0)
    const r = this.crane.root
    r.position.set(this.cx, spot.y, this.cz)
    // Local x along the rails: turned onto z when they run that way.
    r.rotation.y = spot.alongX ? 0 : -Math.PI / 2
    host.propParent(this.cx, this.cz).add(r)
    // The hook tip's height over the rails at rest (its local y chain).
    this.tipY = spot.y + 0.9 - this.rest - 0.34
    if (spot.carry === 'crate') {
      this.idleLoad = buildCrate(theme).root
      this.crane.hookTip.add(this.idleLoad)
      this.idleLoad.position.y = -CRATE_H - 0.02
    } else this.idleLoad = null
  }

  /** Where a drum's feeder hangs: at the −u end, back to the round wall. */
  private feeder(len: number): CraneFeeder | undefined {
    if (!this.spot.inside) return undefined
    const u = this.stopU(len) + FEED_GAP
    return { u: -u, depth: this.spot.inside - u + 0.15 }
  }

  /** The bridge goes no further than this. */
  private stopU(len = this.alongX ? this.spot.x1 - this.spot.x0 : this.spot.z1 - this.spot.z0): number {
    return len / 2 - (this.spot.inside ? DRUM_STOP : 1.2)
  }

  /** World (x, z) → the crane's (u, v). */
  private uv(x: number, z: number): { u: number; v: number } {
    const dx = x - this.cx
    const dz = z - this.cz
    // Turned by −90°: local (u, v) lands on world (−v, u).
    return this.alongX ? { u: dx, v: dz } : { u: dz, v: -dx }
  }

  /** The hook's world (x, z) now. */
  hookAt(): { x: number; z: number; y: number } {
    const { u, v } = this.crane
    return this.alongX ? { x: this.cx + u, z: this.cz + v, y: this.tipY } : { x: this.cx - v, z: this.cz + u, y: this.tipY }
  }

  /** Whether (x, z) is under this crane. */
  covers(x: number, z: number): boolean {
    const s = this.spot
    const m = s.inside ? 1 : 0
    return x > s.x0 + m && x < s.x1 - m && z > s.z0 + m && z < s.z1 - m
  }

  /** A body that leaps from (x0, z0) up onto the wall at (x, z), and on off it
   *  to (x1, z1), would meet this crane: a rail (they run along the walls'
   *  tops), its bridge, or what hangs in the way. `feet`: how high he is at
   *  that share of the way up to the wall (a crane inside the hall). */
  inWay(x0: number, z0: number, x: number, z: number, x1: number, z1: number, feet?: (k: number) => number): boolean {
    const s = this.spot
    if (s.inside) return this.inPath(x0, z0, x, z, feet ?? (() => s.y))
    const len = this.alongX ? s.x1 - s.x0 : s.z1 - s.z0
    const span = this.alongX ? s.z1 - s.z0 : s.x1 - s.x0
    const a = this.uv(x, z)
    const b = this.uv(x1, z1)
    if (Math.abs(a.u - this.crane.u) < 2.6) return true
    for (let k = 0; k <= 1; k += 0.1) {
      const u = a.u + (b.u - a.u) * k
      const v = a.v + (b.v - a.v) * k
      if (Math.abs(Math.abs(v) - span / 2) < 1.1 && Math.abs(u) < len / 2 + 0.9) return true
    }
    const h = this.hookAt()
    const l2 = (x - x0) ** 2 + (z - z0) ** 2 || 1
    const k = Math.max(0, Math.min(1, ((h.x - x0) * (x - x0) + (h.z - z0) * (z - z0)) / l2))
    return Math.hypot(x0 + (x - x0) * k - h.x, z0 + (z - z0) * k - h.z) < 1.5
  }

  /** The same inside a round hall: his body on the way there against the
   *  rails, the bridge, the feeder and the hanging load. */
  private inPath(x0: number, z0: number, x: number, z: number, feet: (k: number) => number): boolean {
    const { y } = this.spot
    const a = this.uv(x0, z0)
    const b = this.uv(x, z)
    const span = (this.alongX ? this.spot.z1 - this.spot.z0 : this.spot.x1 - this.spot.x0) / 2
    const stop = this.stopU()
    for (let k = 0; k <= 1; k += 0.04) {
      const u = a.u + (b.u - a.u) * k
      const v = a.v + (b.v - a.v) * k
      const f = feet(k)
      const at = (lo: number, hi: number): boolean => f < y + hi && f + 1.9 > y + lo
      if (Math.abs(Math.abs(v) - span) < 0.75 && at(-0.4, 0.6)) return true
      if (Math.abs(u - this.crane.u) < 1 && Math.abs(v) < span + 0.5 && at(0.2, 1.7)) return true
      if (Math.abs(v) < 1.4 && u < -stop && at(-2.8, 0)) return true
      if (Math.hypot(u - this.crane.u, v - this.crane.v) < 1.2 && at(-2.1, 1.7)) return true
    }
    return false
  }

  /** The idle crate's middle, while it hangs there (null: none, broken, or
   *  away while the hook carries a delivery). */
  loadAt(): { x: number; y: number; z: number } | null {
    if (!this.idleLoad || this.loadBroken || this.job) return null
    const h = this.hookAt()
    return { x: h.x, y: h.y - 0.02 - CRATE_H / 2, z: h.z }
  }

  /** How low the crane's hanging load reaches (its idle crate's underside,
   *  else the hook's tip): a spy cam keeps under it (`sim/tutorialLife.ts`). */
  get lowest(): number {
    return this.tipY - (this.idleLoad ? CRATE_H + 0.02 : 0)
  }

  /** A crate hangs on the hook, the crane at rest: it may drop it. */
  get canDrop(): boolean {
    return !!this.idleLoad && !this.loadBroken && !this.job && !this.parked
  }

  /**
   * Fetch a new crate (a crane with a feeder, its hook empty): it rolls back
   * to the wall, and one slides out through the curtain under its magnet.
   * The hook holds it, and it can be shot, once it is all the way out.
   */
  feed(): void {
    if (!this.spot.inside || !this.idleLoad || !this.loadBroken || this.job || this.feedT >= 0) return
    this.feedT = 0
    this.feedFrom.u = this.crane.u
    this.feedFrom.v = this.crane.v
  }

  private stepFeed(dt: number): void {
    const was = this.feedT
    this.feedT += dt
    const load = this.idleLoad!
    const c = this.crane
    const k = Math.min(1, this.feedT / FEED_ROLL)
    const e = k * k * (3 - 2 * k)
    c.at(this.feedFrom.u + (-this.stopU() - this.feedFrom.u) * e, this.feedFrom.v * (1 - e))
    if (k < 1) return
    const h = this.hookAt()
    if (was < FEED_ROLL) {
      c.hookTip.add(load)
      load.visible = true
      this.host.sfx('trapHiss', h.x, h.z)
    }
    const s = Math.min(1, (this.feedT - FEED_ROLL) / FEED_SLIDE)
    load.position.set(-(FEED_GAP + FEED_IN) * (1 - s * s * (3 - 2 * s)), -CRATE_H - 0.02, 0)
    if (s < 1) return
    this.feedT = -1
    this.loadBroken = false
    this.wander.t = 1
    this.wanderT = 1
    this.host.sfx('tink', h.x, h.z)
  }

  /** Stay where it is from now on. */
  stop(): void {
    this.stopped = true
  }

  /** The hook lets its crate go: empty until a refill. */
  private emptyHook(): void {
    if (!this.idleLoad || this.loadBroken) return
    this.loadBroken = true
    this.idleLoad.visible = false
    this.idleLoad.removeFromParent()
    if (this.refills) this.refillT = CRANE_REFILL
  }

  /** A fresh crate onto the empty hook (a little clank). */
  refill(): void {
    if (!this.idleLoad || !this.loadBroken) return
    this.loadBroken = false
    this.refillT = -1
    this.crane.hookTip.add(this.idleLoad)
    this.idleLoad.position.y = -CRATE_H - 0.02
    this.idleLoad.visible = !this.job
    const h = this.hookAt()
    this.host.sfx('tink', h.x, h.z)
  }

  /**
   * A supply drop (the tutorial: Flux is hurt under the crane): the crane
   * rolls over (x, z) with its own crate and lets it go. It lands whole on
   * the floor at `groundY` with a thud and a puff of dust; `onLand` stands
   * the real, breakable crate there in its place (the carried one is only
   * its look in flight: no solid, no target, while it swings overhead).
   * False when it has no crate to drop right now.
   * `show`: the tutorial's first crane, which players walked under without
   * a look up: slower, blinking and clacking all the way.
   */
  dropLoad(x: number, z: number, groundY: number, onLand: () => void, show = false): boolean {
    if (!this.canDrop) return false
    const obj = buildCrate(this.theme).root
    this.host.propParent(x, z).add(obj)
    this.emptyHook()
    this.deliver(obj, x, z, groundY, CRATE_H, () => {
      const fx = this.host.fx
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2
        fx.emit({ x: x + Math.cos(a) * 0.6, y: groundY + 0.1, z: z + Math.sin(a) * 0.6, vy: 0.4, color: '#c9bfa8', size: 0.45, sizeEnd: 0.9, life: 0.4 })
      }
      this.host.sfx('bonk', x, z)
      obj.removeFromParent()
      onLand()
    }, show)
    return true
  }

  /** A shot (x, y, z, radius r) on the idle crate. */
  shotHitsLoad(x: number, y: number, z: number, r: number): boolean {
    const c = this.loadAt()
    if (!c) return false
    return Math.abs(y - c.y) <= CRATE_H / 2 + r && Math.hypot(x - c.x, z - c.z) <= LOAD_R + r
  }

  /** The idle crate breaks: splinters, a bonk, the hook left empty. Where
   *  it was (for its loot), or null when there was none to break. */
  breakLoad(): { x: number; y: number; z: number } | null {
    const c = this.loadAt()
    if (!c) return null
    this.emptyHook()
    this.host.fx.sparks(c.x, c.y, c.z, this.theme.crate, 14, 5, 0.22)
    this.host.fx.emit({ x: c.x, y: c.y, z: c.z, color: '#ffffff', size: 1.1, sizeEnd: 1.8, life: 0.18 })
    this.host.sfx('bonk', c.x, c.z)
    return c
  }

  /** Straight over (x, z), and stay there (the golem it holds). */
  park(x: number, z: number): void {
    const { u, v } = this.uv(x, z)
    this.crane.at(u, v)
    this.parked = true
  }

  /** Let the parked spot go: back to wandering. */
  unpark(): void {
    this.parked = false
    this.wanderT = IDLE_EVERY
  }

  /**
   * Bring `obj` (a mesh standing at (x, groundY, z), `height` tall) there:
   * it rides under the hook while the crane rolls over, then falls and lands
   * where it stands. `onLand` once it is down.
   */
  deliver(obj: Object3D, x: number, z: number, groundY: number, height: number, onLand?: () => void, show = false): void {
    this.parked = false
    // (Called away from its feeder: that crate stays inside)
    this.feedT = -1
    // The crane hands its own crate down: the hook is empty after the
    // delivery (2026-12-15: it used to hide its crate while it carried and
    // show it again after — a crate out of nowhere).
    this.emptyHook()
    if (this.idleLoad) this.idleLoad.visible = false
    this.job = {
      obj, x, z, groundY, height, onLand, show, travel: show ? SHOW_TRAVEL : TRAVEL, t: 0, from: { u: this.crane.u, v: this.crane.v }, to: this.uv(x, z),
      falling: false, y: this.tipY - height - 0.02, vy: 0
    }
    obj.position.set(this.hookAt().x, this.tipY - height - 0.02, this.hookAt().z)
    this.host.sfx('trapHiss', x, z)
  }

  /** Nothing under way (no delivery, no refill, not at its feeder) and its room
   *  hidden: it stands still, nobody can see it. */
  get resting(): boolean {
    return !this.job && this.refillT <= 0 && this.feedT < 0 && this.crane.root.parent?.visible === false
  }

  update(dt: number, time: number): void {
    const c = this.crane
    if (this.refillT > 0) {
      this.refillT -= dt
      if (this.refillT <= 0 && !this.job) this.refill()
      else if (this.refillT <= 0) this.refillT = 0.5
    }
    // (Still while it holds the golem, which hangs where it was hung)
    c.setDrop(this.rest + (this.parked ? 0 : Math.sin(time * 0.7 + this.cx) * 0.05))
    const j = this.job
    if (j) {
      if (!j.falling) {
        const beat = Math.floor(j.t / SHOW_BEAT)
        j.t += dt
        const k = Math.min(1, j.t / j.travel)
        const e = k * k * (3 - 2 * k)
        c.at(j.from.u + (j.to.u - j.from.u) * e, j.from.v + (j.to.v - j.from.v) * e)
        const h = this.hookAt()
        j.obj.position.set(h.x, j.y, h.z)
        if (j.show && Math.floor(j.t / SHOW_BEAT) !== beat) {
          this.host.fx.emit({ x: h.x, y: h.y + 0.5, z: h.z, color: '#ffb52e', size: 1.5, sizeEnd: 0.3, life: 0.3 })
          this.host.sfx('trapClick', h.x, h.z)
        }
        if (k >= 1) {
          j.falling = true
          this.host.sfx('alert', j.x, j.z)
        }
        return
      }
      j.vy += CRANE_G * dt
      j.y -= j.vy * dt
      if (j.y <= j.groundY) {
        j.y = j.groundY
        j.obj.position.set(j.x, j.groundY, j.z)
        this.landed(j.x, j.groundY, j.z)
        this.job = null
        if (this.idleLoad && !this.loadBroken) this.idleLoad.visible = true
        j.onLand?.()
        this.wanderT = IDLE_EVERY
        return
      }
      j.obj.position.set(j.x, j.y, j.z)
      return
    }
    if (this.feedT >= 0) { this.stepFeed(dt); return }
    if (this.parked || this.stopped) return
    // Idle: roll to a new spot now and then.
    const w = this.wander
    if (w.t < 1) {
      w.t = Math.min(1, w.t + dt / (TRAVEL * 2.2))
      const e = w.t * w.t * (3 - 2 * w.t)
      c.at(w.from.u + (w.to.u - w.from.u) * e, w.from.v + (w.to.v - w.from.v) * e)
      return
    }
    this.wanderT -= dt
    if (this.wanderT > 0) return
    const s = this.spot
    const len = this.alongX ? s.x1 - s.x0 : s.z1 - s.z0
    const span = this.alongX ? s.z1 - s.z0 : s.x1 - s.x0
    const r = (Math.sin(time * 12.9898 + this.cx) * 43758.5453) % 1
    const q = (Math.sin(time * 78.233 + this.cz) * 12345.678) % 1
    w.from = { u: c.u, v: c.v }
    w.to = { u: r * (len / 2 - 1.2), v: q * (span / 2 - 1.2) }
    w.t = 0
    this.wanderT = IDLE_EVERY + Math.abs(r) * IDLE_JITTER
  }

  /** A thud: dust round the foot, a little shake if he is close. */
  landed(x: number, y: number, z: number): void {
    this.host.fx.riseRing(x, y + 0.08, z, '#d8c8a8', 1.0, 20)
    this.host.fx.sparks(x, y + 0.2, z, '#c8b898', 14, 4, 0.2)
    this.host.sfx('door', x, z)
    const p = this.host.player
    if (Math.hypot(p.x - x, p.z - z) < 9) this.host.shake(0.22)
  }

  dispose(): void {
    this.crane.root.removeFromParent()
  }
}
