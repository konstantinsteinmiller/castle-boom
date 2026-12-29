import { CELL, Cell, type DrawbridgeSpec, type Terrain } from '../../world/levelGen'
import { floorAt, type Plat, type Rail } from '../../world/nav'
import { buildDrawbridge, LAMP_OFF, LAMP_ON, RAIL_IN, RAIL_TOP, type DrawbridgeMesh } from '../../models/stageProps/drawbridge'
import { TargetArrow } from '../../fx/lessonHologram'
import type { ClimbBody, ClimbHost } from '../climb'
import { AtlasCue, type StageFeature } from '../stageFeatures'

/**
 * ─── Drawbridges (#215, the Wake-Up Call's cliff hall) ───────────────────────
 *
 * A pit too wide to cross, and a deck folded into a tower's side. The room's
 * KEY machine (`Enemy.opensBridge`: the hall's Hardhat, on the near side)
 * works the two tower decks: it falls, they slide out (OUT_TIME s, the
 * farthest section first), lock, and are floor from then on (`nav.plats`,
 * like a neon bridge). The towers need the wall-kick or the ladder to climb.
 *
 * A `clear` deck (the middle one, at floor level) comes out once the hall's
 * own machines are down, the Hardhat and the Guardroid: the plain way over,
 * and from then on the kick arrows and the kick reminder stand down. A spy
 * cam, a bonus or an optional machine never holds it back.
 *
 * (Until 3.0.4 a blue Rotor Drone over the far lip worked the bridges, a big
 * yellow arrow over it. Players had three things to shoot and an arrow on
 * the one that did not open the middle; the owner cut it, 2026-12-25.)
 *
 * A resumed stage that had a bridge out has it out again at once (the save is
 * one flag per hall, `down`, and one per deck, `clear`).
 */

/** A floor-level deck's sections wait this far under the floor (m): the
 *  guard rails (0.65 m over the deck) stay out of sight. */
const GROUND_SINK = 1.0
/** How long the decks take to come out (s). */
export const OUT_TIME = 2.4
/** The arrows over the kick shafts once the decks are out (#Event-Analysis
 *  2026-12-07: "up here"), and how long Flux may stand on the hall floor
 *  with the decks out before Atlas says the kick again (s). */
const KICK_ARROW_SIZE = 1.2
export const KICK_REMIND_AFTER = 18

interface BridgeRt {
  def: DrawbridgeSpec
  plat: Plat
  /** Its two guard rails: solid once the deck is floor. */
  rails: Rail[]
  mesh: DrawbridgeMesh
  /** 0 in .. 1 out. */
  p: number
  /** Its hall (`halls`), or -1 for a `clear` deck. */
  group: number
  /** A `clear` deck: its room has been cleared (latched, saved). */
  cleared: boolean
  x: number
  z: number
}

/** A tower's kick shaft: the arrow hangs over its lip. */
interface KickRt {
  x: number
  z: number
  /** The shaft's top (m). */
  y1: number
  arrow: TargetArrow
}

/** A hall whose key machine works its tower decks. */
interface HallRt {
  room: number
  /** The key machine fell: the tower decks come out (latched, saved). */
  down: boolean
}

export class DrawbridgeFeature implements StageFeature {
  private readonly host: ClimbHost
  readonly bridges: BridgeRt[] = []
  readonly halls: HallRt[] = []
  private readonly cues: AtlasCue[] = []
  readonly kicks: KickRt[] = []
  /** Flux has been up on a tower or a deck: the kick arrows are done. */
  climbed = false
  /** Seconds on the hall floor with the decks out (the kick reminder). */
  private stuckT = 0
  private reminded = false
  /** Play has begun: from here on a hall with no machine left is a cleared one. */
  private begun = false

  constructor(host: ClimbHost, t: Terrain) {
    this.host = host
    const nav = host.nav
    const map = host.map
    for (const d of t.drawbridges ?? []) {
      let group = d.clear ? -1 : this.halls.findIndex(q => q.room === d.room)
      if (group < 0 && !d.clear) {
        group = this.halls.length
        this.halls.push({ room: d.room, down: false })
      }
      // The deck's footprint: its cells along (di, dj), one wide.
      const x0 = Math.min(d.i, d.i + d.di * (d.n - 1)) * CELL
      const z0 = Math.min(d.j, d.j + d.dj * (d.n - 1)) * CELL
      const x1 = x0 + (d.di ? d.n : 1) * CELL
      const z1 = z0 + (d.dj ? d.n : 1) * CELL
      const plat: Plat = { x0, z0, x1, z1, top: -1e4, dx: 0, dz: 0 }
      nav.plats!.push(plat)
      // (From each rail out to the deck's edge: nobody stands outside it)
      const rail = (a: number, b: number): Rail => ({
        ...(d.di ? { x0: x0 + 0.15, x1: x1 - 0.15, z0: z0 + a, z1: z0 + b } : { x0: x0 + a, x1: x0 + b, z0: z0 + 0.15, z1: z1 - 0.15 }),
        y0: d.y, y1: d.y + RAIL_TOP, on: false
      })
      const rails = [rail(0, CELL / 2 - RAIL_IN), rail(CELL / 2 + RAIL_IN, CELL)]
      nav.rails!.push(...rails)
      // The lamp stands on the wall's side: the way across (local z) that has no floor.
      const px = -d.dj
      const pz = d.di
      const wall = map.cell[(d.j - d.dj + pz) * map.w + d.i - d.di + px] === Cell.Void
      // A floor-level deck has no tower: it waits under the floor's lip.
      const mesh = buildDrawbridge(d.n, CELL, wall ? 1 : -1, d.clear ? GROUND_SINK : undefined)
      // The hinge line: the near edge of the first cell, level with its top.
      const hx = d.di > 0 ? d.i * CELL : d.di < 0 ? (d.i + 1) * CELL : (d.i + 0.5) * CELL
      const hz = d.dj > 0 ? d.j * CELL : d.dj < 0 ? (d.j + 1) * CELL : (d.j + 0.5) * CELL
      for (const g of [mesh.root, mesh.deck]) {
        g.position.set(hx, d.y, hz)
        // Local +x runs along (di, dj): a turn about y takes +x to (cos, −sin).
        g.rotation.y = Math.atan2(-d.dj, d.di)
        host.propParent(hx, hz).add(g)
      }
      this.bridges.push({ def: d, plat, rails, mesh, p: 0, group, cleared: false, x: hx, z: hz })
      // Atlas: one line at the foot of the first bridge's tower.
      if (!this.cues.length) {
        const cx = hx - d.di * CELL * 2.5
        const cz = hz - d.dj * CELL * 2.5
        this.cues.push(new AtlasCue(host, 'hint.scrapyard.bridge', cx, cz, floorAt(nav, cx, cz), 8, 3))
      }
    }
    // The way up once the decks are out: each tower's kick shaft in the
    // decks' rooms (the hall's climbs), an arrow over its lip.
    const rooms = new Set(this.halls.map(d => d.room))
    for (const c of t.climbs ?? []) {
      const L = rooms.has(c.room) ? t.ladders[c.ladders[0]!] : undefined
      if (!L?.kick) continue
      const x = L.di ? (L.di > 0 ? (L.i + 1) * CELL : L.i * CELL) : (L.i + 0.5) * CELL
      const z = L.dj ? (L.dj > 0 ? (L.j + 1) * CELL : L.j * CELL) : (L.j + 0.5) * CELL
      const arrow = new TargetArrow(KICK_ARROW_SIZE)
      host.propParent(x, z).add(arrow.root)
      this.kicks.push({ x, z, y1: L.y1, arrow })
    }
  }

  update(dt: number, _time: number, p: ClimbBody, playing: boolean): void {
    if (playing) this.begun = true
    for (const h of this.halls) if (!h.down && this.gone(h.room, true)) this.unlock(h)
    for (const b of this.bridges) if (b.group < 0 && !b.cleared && this.gone(b.def.room, false)) b.cleared = true
    for (const b of this.bridges) {
      const open = this.isOpen(b)
      const to = open ? 1 : 0
      if (b.p === to) continue
      b.p = open ? Math.min(1, b.p + dt / OUT_TIME) : 0
      b.mesh.set(b.p)
      // Floor only once it has locked.
      this.floor(b)
      if (b.p >= 1) {
        b.mesh.lamp.color.set(LAMP_ON)
        this.host.sfx('door', b.x, b.z)
        this.host.shake(0.25)
      }
    }
    // "Bridge locked" only while all are: the Hardhat down, the line is
    // stale (a tester heard it with the decks already out).
    for (const c of this.cues) {
      if (this.halls.every(h => h.down)) c.said = true
      c.update(p, playing)
    }
    this.pointKicks(dt, p, playing)
  }

  /** Out and locked, the deck is floor and its rails hold. */
  private floor(b: BridgeRt): void {
    b.plat.top = b.p >= 1 ? b.def.y : -1e4
    for (const r of b.rails) r.on = b.p >= 1
  }

  /** Flux stands in a hall whose decks this works. */
  private inHall(p: ClimbBody): boolean {
    const map = this.host.map
    const here = map.room[Math.floor(p.z / CELL) * map.w + Math.floor(p.x / CELL)]
    return this.halls.some(h => h.room === here)
  }

  /** The hall's step for the objective card: its two machines until the
   *  middle deck is out, nothing once Flux went over by a tower. */
  objective(p: ClimbBody): string | null {
    return this.climbed || this.middleOut() || !this.inHall(p) ? null : 'bridge'
  }

  /**
   * The decks are out and Flux is still on the hall floor: an arrow over each
   * kick shaft, and after KICK_REMIND_AFTER there Atlas says the kick once
   * more. Up on a tower or a deck once, and both are done.
   */
  private pointKicks(dt: number, p: ClimbBody, playing: boolean): void {
    if (!this.kicks.length) return
    const inHall = this.inHall(p)
    const out = this.bridges.some(b => b.group >= 0 && b.p >= 1)
    if (out && inHall && p.y > this.kicks[0]!.y1 - 0.3) this.climbed = true
    // The middle deck is out: no climb is needed any more.
    const show = out && inHall && !this.climbed && !this.middleOut()
    for (const k of this.kicks) k.arrow.update(dt, show, k.x, k.y1, k.z)
    if (!show || !playing || p.ladder >= 0) return
    this.stuckT += dt
    if (!this.reminded && this.stuckT >= KICK_REMIND_AFTER) {
      this.reminded = true
      this.host.say('hint.neon.kick')
    }
  }

  /** Open (or opening): its hall's key machine down, or its room cleared. */
  private isOpen(b: BridgeRt): boolean {
    return b.group < 0 ? b.cleared : this.halls[b.group]!.down
  }

  /** A `clear` deck is out and locked. */
  private middleOut(): boolean {
    return this.bridges.some(b => b.group < 0 && b.p >= 1)
  }

  /** Nothing of the room's own cast stands any more (`key`: none of its key
   *  machines). A machine that is not in the list at all is down too: a
   *  resumed stage does not bring its fallen ones back. */
  private gone(room: number, key: boolean): boolean {
    const es = this.host.enemies
    if (!this.begun || !es) return false
    return !es.some(e => e.room === room && e.state !== 'dead' &&
      (key ? e.opensBridge : !e.fixture && !e.bonus && !e.optional && !e.spyCam && !e.sky))
  }

  /** The key machine fell: the tower decks start to come out. */
  private unlock(h: HallRt): void {
    h.down = true
    const b = this.bridges.find(q => q.group >= 0 && this.halls[q.group] === h)
    if (b) this.host.sfx('energy', b.x, b.z)
  }

  dispose(): void {
    for (const k of this.kicks) k.arrow.dispose()
  }

  save(): unknown {
    return { down: this.halls.map(h => (h.down ? 1 : 0)), cues: this.cues.map(c => (c.said ? 1 : 0)), clear: this.bridges.map(b => (b.cleared ? 1 : 0)) }
  }

  restore(s: unknown): void {
    const o = s as { down?: unknown; cues?: unknown; clear?: unknown } | null
    if (!o || typeof o !== 'object') return
    if (Array.isArray(o.down)) {
      this.halls.forEach((h, i) => { h.down = (o.down as unknown[])[i] === 1 })
      if (Array.isArray(o.clear)) this.bridges.forEach((b, i) => { b.cleared = (o.clear as unknown[])[i] === 1 })
      // Out already: out at once, locked. Not yet: folded.
      for (const b of this.bridges) {
        const out = this.isOpen(b)
        b.p = out ? 1 : 0
        b.mesh.set(b.p)
        this.floor(b)
        b.mesh.lamp.color.set(out ? LAMP_ON : LAMP_OFF)
      }
    }
    if (Array.isArray(o.cues)) this.cues.forEach((c, i) => { c.said = (o.cues as unknown[])[i] === 1 })
  }
}
