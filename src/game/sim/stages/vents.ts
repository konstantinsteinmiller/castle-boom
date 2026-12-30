import { Color } from 'three'
import { CELL, type Terrain, type VentSpec } from '../../world/levelGen'
import { buildVents, FIRE_LOOK, JET_LEN, COLUMN_H, type VentLook, type VentAt, type VentBank, type VentMesh } from '../../models/stageProps/vents'
import { BANK_MOST } from '../../fx/flameCone'
import type { ClimbBody, ClimbHost } from '../climb'
import type { StageFeature } from '../stageFeatures'

/**
 * ─── Stage vents: fire (and, in its own file, frost) on a rhythm ────────────
 *
 * A vent (`Terrain.vents`) sits at cell (i, j). With (dx, dz) a unit axis it
 * is a nozzle in the wall on the cell's −(dx, dz) side, its mouth at height
 * `y`, jetting ACROSS the cell along (dx, dz); with both 0 it is a grate in
 * the floor (`y`) and the jet is a column over the cell. Either way the jet
 * covers that one cell, so the cells beside it are always cold — a level
 * puts its vents so a cold cell is always there to stand on.
 *
 * Each cycle of `period` s (offset by `phase` on the mission clock):
 *   warn   VENT_WARN s: the mouth pulses, a hiss, a ring on the floor under
 *          the jet (`host.markers`);
 *   burn   `on` s: the roar, the jet flares out; whoever stands in it at its
 *          height is hit once per burst — a red-ring rule, not blockable;
 *   idle   the rest: the pilot glows dim.
 *
 * One class for every kind: `VentFeature` takes the kind it drives and its
 * `VentStyle` (cost, sounds, colours, what a hit does besides the damage),
 * so a frost thrower is a style and a line in `buildStageFeatures`. The
 * timing and the jet's shape are pure functions (`ventStage`, `inJet`), for
 * the tests and for any other kind. Meshes: `models/stageProps/vents.ts`.
 * Nothing allocates per step.
 */

/** The warning before each burst (s). */
export const VENT_WARN = 0.8
/** A wall jet's half width (m) and a floor column's radius, both counting
 *  a little of Flux's body. */
const JET_HALF = 1.0
const COLUMN_R = 1.2
/** A floor column's mark: a little wider, its teeth clear of the grate. */
const GRATE_MARK = 1.35
/** Flux's height for a jet at chest height (m). */
const BODY_H = 1.75
/** Vents farther than this (m) or this many metres off Flux's floor keep
 *  quiet: no ring, no hiss, no motes. */
const NEAR = 26
const NEAR_DY = 5

export type VentStage = 'idle' | 'warn' | 'burn'

/** Seconds into vent `v`'s current cycle at `time`. */
export const ventClock = (v: VentSpec, time: number): number => {
  const u = (time + v.phase) % v.period
  return u < 0 ? u + v.period : u
}

/** Which cycle vent `v` is in at `time` (a burst's id). */
export const ventCycle = (v: VentSpec, time: number): number => Math.floor((time + v.phase) / v.period)

/** The stage `u` seconds into a cycle whose jet roars `on` s. */
const stageAt = (u: number, on: number): VentStage => (u < VENT_WARN ? 'warn' : u < VENT_WARN + on ? 'burn' : 'idle')

/** Where in its cycle vent `v` is at `time`. */
export const ventStage = (v: VentSpec, time: number): VentStage => stageAt(ventClock(v, time), v.on)

/** A wall vent's mouth (on its wall, `y` high); a floor vent's grate centre. */
export const ventMouth = (v: VentSpec): { x: number; z: number } => ({
  x: (v.i + 0.5) * CELL - v.dx * CELL / 2,
  z: (v.j + 0.5) * CELL - v.dz * CELL / 2
})

/** Is a body with its feet at (x, y, z) inside vent `v`'s jet? A wall jet
 *  runs a cell long from the wall and must pass between the feet and the
 *  head; a floor column rises COLUMN_H over its grate. */
export const inJet = (v: VentSpec, x: number, y: number, z: number): boolean => {
  const cx = (v.i + 0.5) * CELL
  const cz = (v.j + 0.5) * CELL
  if (!v.dx && !v.dz) {
    return (x - cx) ** 2 + (z - cz) ** 2 < COLUMN_R * COLUMN_R && y > v.y - 0.5 && y < v.y + COLUMN_H - 0.4
  }
  const mx = cx - v.dx * CELL / 2
  const mz = cz - v.dz * CELL / 2
  const along = (x - mx) * v.dx + (z - mz) * v.dz
  const across = Math.abs((x - mx) * v.dz - (z - mz) * v.dx)
  return along > 0 && along < JET_LEN + 0.2 && across < JET_HALF && v.y > y - 0.3 && v.y < y + BODY_H + 0.3
}

/** What a kind of vent does and looks like. */
export interface VentStyle {
  /** Share of max health one burst costs. */
  cost: number
  warnSfx: string
  burnSfx: string
  look: VentLook
  /** Anything a hit does besides the damage (a frost slow). */
  onHit?(p: ClimbBody): void
  /** The hazard's kind for the trap-hit freeze-frame ('flame', 'ice'). */
  hazard?: string
}

export const FIRE_STYLE: VentStyle = { cost: 0.15, warnSfx: 'trapHiss', burnSfx: 'flameJet', look: FIRE_LOOK, hazard: 'flame' }

interface VentRt {
  def: VentSpec
  mesh: VentMesh
  bank: VentBank
  /** The jet cell's centre and the floor under it. */
  cx: number
  cz: number
  /** The cycle the warning / the roar / the hit last fired in. */
  warned: number
  roared: number
  hitCyc: number
  /** Motes owed (fractional, per step). */
  acc: number
}

export class VentFeature implements StageFeature {
  private vents: VentRt[] = []
  private readonly banks: VentBank[] = []
  private lampIdle: Color
  private lampWarn: Color
  private lampHot: Color

  constructor(private host: ClimbHost, t: Terrain, kind: VentSpec['kind'], private style: VentStyle = FIRE_STYLE) {
    this.lampIdle = new Color(style.look.lampIdle)
    this.lampWarn = new Color(style.look.lampWarn)
    this.lampHot = new Color(style.look.lampHot)
    // One bank a room (two, past what one can hold)
    const open = new Map<object, { room: ReturnType<ClimbHost['propParent']>; at: VentAt[]; of: VentSpec[] }>()
    const build = (o: { room: ReturnType<ClimbHost['propParent']>; at: VentAt[]; of: VentSpec[] }): void => {
      const bank = buildVents(host.theme, style.look, host.fx, o.at)
      o.room.add(bank.root)
      this.banks.push(bank)
      o.of.forEach((def, k) => this.vents.push({ def, mesh: bank.vents[k]!, bank, cx: (def.i + 0.5) * CELL, cz: (def.j + 0.5) * CELL, warned: -1, roared: -1, hitCyc: -1, acc: 0 }))
    }
    for (const v of t.vents ?? []) {
      if (v.kind !== kind) continue
      const m = ventMouth(v)
      const room = host.propParent((v.i + 0.5) * CELL, (v.j + 0.5) * CELL)
      let o = open.get(room)
      if (!o) open.set(room, o = { room, at: [], of: [] })
      o.at.push({ x: m.x, y: v.y, z: m.z, dx: v.dx, dz: v.dz })
      o.of.push(v)
      if (o.of.length === BANK_MOST) { build(o); open.delete(room) }
    }
    for (const o of open.values()) build(o)
  }

  update(dt: number, time: number, p: ClimbBody, playing: boolean): void {
    for (const rt of this.vents) if (!this.host.farOff?.(rt.cx, rt.cz)) this.step(rt, dt, time, p, playing)
    for (const b of this.banks) b.tick(time)
  }

  private step(rt: VentRt, dt: number, time: number, p: ClimbBody, playing: boolean): void {
    const v = rt.def
    const u = ventClock(v, time)
    const cyc = ventCycle(v, time)
    const stage = stageAt(u, v.on)
    const near = Math.abs(p.y - v.y) < NEAR_DY && (p.x - rt.cx) ** 2 + (p.z - rt.cz) ** 2 < NEAR * NEAR
    const m = rt.mesh
    const room = rt.bank.root.parent
    const shown = !room || room.visible
    if (stage === 'warn') {
      // Pulse faster as the burst nears; hiss and ring once a cycle.
      const k = u / VENT_WARN
      m.lamp(Math.floor(u * (8 + k * 14)) % 2 ? this.lampWarn : this.lampIdle)
      if (rt.warned !== cyc) {
        rt.warned = cyc
        if (near) {
          this.host.sfx(this.style.warnSfx, rt.cx, rt.cz)
          // What it will burn: the column's round, or the strip before the wall.
          if (!v.dx && !v.dz) this.host.markers.spawn(rt.cx, rt.cz, GRATE_MARK, VENT_WARN + v.on, null, undefined, { hold: v.on })
          else {
            const mo = ventMouth(v)
            this.host.markers.lane(mo.x, mo.z, mo.x + v.dx * JET_LEN, mo.z + v.dz * JET_LEN, JET_HALF, VENT_WARN + v.on, null, undefined, { hold: v.on })
          }
        }
      }
      m.fire(0)
      if (shown && near) {
        rt.acc += dt * 10 * k
        const n = Math.floor(rt.acc)
        rt.acc -= n
        if (n) m.spit(n, 2)
      }
    } else if (stage === 'burn') {
      const b = u - VENT_WARN
      // Flare out fast, flicker, die back at the end.
      const grow = Math.min(1, b / 0.12)
      const fade = Math.min(1, (v.on - b) / 0.2)
      const f = grow * fade
      m.lamp(this.lampHot)
      m.fire(f, Math.max(0.05, f * (0.92 + Math.sin(time * 37 + v.i) * 0.08)), 0.8 + 0.2 * f)
      if (rt.roared !== cyc) {
        rt.roared = cyc
        if (near) this.host.sfx(this.style.burnSfx, rt.cx, rt.cz)
      }
      if (shown && near) {
        rt.acc += dt * 45
        const n = Math.floor(rt.acc)
        rt.acc -= n
        if (n) m.spit(n, 9)
      }
      // Machines in the jet burn too (a Guardroid stood in the flames
      // unharmed, and the level's fire read as scenery).
      if (f > 0.3) {
        const mo = ventMouth(v)
        this.host.hurtMachines?.(this.style.cost, mo.x, mo.z, (x, y, z) => inJet(v, x, y, z))
      }
      // Whoever is in the jet: once a burst, not blockable.
      if (playing && f > 0.3 && rt.hitCyc !== cyc && inJet(v, p.x, p.y, p.z)) {
        rt.hitCyc = cyc
        const mo = ventMouth(v)
        const r = this.host.hitPlayer(null, Math.round(this.host.combat.maxHp * this.style.cost), { blockable: false, fromX: mo.x, fromZ: mo.z, kind: 'aoe', hazard: this.style.hazard })
        if (r === 'hit') this.style.onHit?.(p)
      }
    } else {
      m.lamp(this.lampIdle)
      m.fire(0)
    }
  }
}
